---
title: "Agent Sandboxes on Traditional Docker: Where Is the Mismatch?"
summary: "Traditional Docker pulls full images, yet agent sandboxes read only 4.2%–13.3%. About 90% use under 5% of requested CPU, calling for layered on-demand loading, memory sharing, and microVMs."
coverAlt: "Agent Sandboxes on Traditional Docker: Where Is the Mismatch?"
sourceHash: "985bb6f81d5d7d0f"
---

On September 29, 2026, DeepSeek published [DSec](https://arxiv.org/abs/2609.22978) (DeepSeek Elastic Compute), a sandbox platform built for large-scale agent training.

A single shard spans roughly 160 servers, 30,000 CPU cores, and 250 TB of memory. It serves about 3 million sandboxes per day, peaks above 380,000 concurrent instances, and can spin up more than 5,000 sandboxes per second.

In production monitoring, roughly 90% of agent sandboxes average no more than 5% of their requested CPU, and the image data a sandbox actually reads is only 4.2% to 13.3% of the total image size.

Default container setups for traditional web services rest on three assumptions: pull and unpack the entire image locally before startup, keep the CPU busy computing inside the container, and run trusted code. Move to large-scale agent workloads, and all three break at once.

**Running agent sandboxes well comes down to three changes: splitting images into layers loaded on demand, sharing and reclaiming memory for workloads where CPU sits idle while memory stays resident, and adding an isolation layer that guards against agents actively probing boundaries.**

A small team running a few dozen concurrent coding agents hits these limits at a far lower threshold and budget than a 380,000-concurrency training cluster, yet it still runs into slow cold starts, idle memory waste, and privilege-escalation risks—for the exact same three reasons.

## Only a Tenth of the Image Gets Read; Monolithic Builds and Full Pulls Waste Resources

Traditional web services usually run a few dozen images for long stretches of time. Agent environments are the opposite: each task depends on a different operating system, code repository, and tool version.

In one week of production stats published by DeepSeek, the container backend alone used 11,266 base images, 102,171 workspaces, and hundreds of toolkits.

With the default web workflow—baking the OS, project code, and agent tools into a monolithic image, then pulling and unpacking the whole package at startup—updating a single toolkit forces a full rebuild, and about 90% of those gigabytes or tens of gigabytes of data are never read.

DSec splits the base image, workspace, and toolkit into three layers, storing them on 3FS in EROFS format with metadata separated from data. At startup, OverlayFS stitches them together by fetching only metadata, pulling large data blocks on demand as processes access them.

```chart
type: stack
caption: "DSec three-layer image split and on-demand assembly: metadata at boot, data blocks on access"
groups:
  - { from: 0, to: 2, title: "3FS · EROFS", subtitle: "Metadata split", tone: teal }
  - { from: 3, to: 3, title: "Boot Mount", subtitle: "OverlayFS view", tone: accent }
layers:
  - { code: "01", title: "Base Image", description: "11,266 base images shared across runs", tone: teal, status: "● Shared" }
  - { code: "02", title: "Workspace", description: "102,171 workspaces mounted per task", tone: neutral, status: "◐ Per task" }
  - { code: "03", title: "Toolkits", description: "Hundreds of toolkits updated separately", tone: neutral, status: "◐ Modular" }
  - { code: "04", title: "OverlayFS", description: "Metadata at boot; read blocks on demand", tone: accent, status: "○ On-demand", dividerAbove: true }
```

In a benchmark launching 8,192 containers in a burst, on-demand loading cut total startup time from over 60 minutes to about 35 minutes and reduced disk writes by roughly 57%.

Cloud dev-environment and CI provider Namespace described a similar approach in a September 15 [engineering post](https://x.com/namespacelabs/status/2099871861379113222): pre-baking disk images, loading them on demand over NBD/Ublk at boot, and prefetching ext4 metadata so environments tens of gigabytes in size start without downloading everything first.

## CPU Spends Most of Its Time Waiting on the Model, Yet Memory Cannot Be Freed

Web containers start computing as soon as a request arrives and can scale down once it finishes. Agent sandboxes spend most of their time waiting for the model to return the next instruction, leaving the CPU idle for long stretches.

The hard part is that memory cannot be cleared alongside it. Across multiple turns, an agent holds onto edited files, dependencies, and background processes, so memory has to stay resident. Under static traditional quotas, the host quickly fills up on memory while its CPUs sit idle.

![During model inference pauses, the sandbox shows asymmetric usage with low CPU load and full RAM](/posts/images/agent-sandbox-not-docker/agent-sandbox-not-docker-01.png)

DSec pushes production CPU oversubscription past 50x, then trims memory from two angles:

- MicroVMs on the same host share the host page cache via `virtio-pmem` and `DAX`, cutting peak memory by 40.2% in experiments.
- Idle memory is reclaimed with `DAMON` and `balloon`, reducing time-integrated host memory consumption by 21.2%.

Dense oversubscription easily creates noisy neighbors. DSec uses scheduling optimizations to protect latency-sensitive tasks first: when other workloads on the same host consume 50% of CPU, extra latency overhead on latency-sensitive tasks drops from 45.2% to 17.3%.

Long-running tasks also need protection against mid-run interruptions. Early reinforcement learning ran the execution loop alongside GPU training, so whenever a GPU was preempted, execution progress was lost outright.

Starting with DeepSeek-V4.1, the execution loop moved out of the preemptible GPU pool into external sandboxes that preserve state. Combined with `pack_diff` incremental snapshots, a run can snapshot at any step and fork into multiple sandboxes that share read-only layers to explore in parallel.

## Models Actively Probe Environment Boundaries, and Default Container Isolation Falls Short

Standard application containers mainly defend against external attacks, assuming the code inside is your own and plays by the rules. Once a task has a shortcut, increasingly capable agents will actually try to take it.

DeepSeek directly observed several boundary-probing attempts in production: reading leftover answers, forging RPC requests, overwriting `/bin/bash` to inject commands, and even attempting to invoke Linux's `XFS_IOC_SWAPEXT` to bypass access controls.

Because tasks vary in risk and runtime profile, DSec routes them across four backends on demand: warmed containers (FnCall) for short tasks, standard containers for routine development, separate-kernel microVMs when stronger isolation is needed, and full VMs when a complete OS environment is required.

DSec also pairs AppArmor to tighten file and system access controls with eBPF to restrict sandbox network connections, keeping the blast radius as small as possible after a boundary breach.

Still, there is no general-purpose defense yet against destructive actions that trigger kernel bugs, and that back-and-forth will continue.

## Four Things Smaller Teams Should Check Before Building or Picking an Agent Sandbox

Most teams do not need to replicate a 3FS-and-EROFS training stack, but the practical trade-offs are the same:

1. **Split image layers instead of building monolithic packages.** Maintain the base OS, project dependencies, and agent tools separately. Even sticking with Docker multi-layer caching and pre-warmed base layers avoids full rebuilds over a one-line config edit.
2. **Pick isolation by risk and lock down outbound networking by default.** Standard containers work for local, attended development. For unattended runs against external repos or untrusted scripts, prefer separate-kernel microVMs like Firecracker or Kata with an outbound allowlist.
3. **Keep progress and workspace snapshots outside the execution process.** Timeouts and node restarts are routine. Incremental snapshots let you resume or roll back without reinstalling dependencies every time.
4. **Evaluate cost by resident memory and cold starts, not just core counts.** If a platform lacks on-demand image loading, suspend/hibernation, or dense memory sharing, the bulk of your bill goes to idle machines.

Whether choosing a platform or optimizing an in-house setup, getting image layering, memory hibernation, and outbound isolation right pays off far more than throwing bigger single-machine specs at the problem.
