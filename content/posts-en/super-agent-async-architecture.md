---
title: "DeepSeek Super-agent: Splitting Out Asynchronous Multi-Tasking"
summary: "In synthetic experiments, a single-session agent handled everything in the main session across all 5 runs, dragging p95 completion time to 29.5 minutes. This prototype uses hard Router/Worker isolation to cut it down to 15.7 minutes."
coverAlt: "DeepSeek Super-agent: Splitting Out Asynchronous Multi-Tasking"
sourceHash: "c7e10a5b5c52cc6a"
---

When you open multiple Coding Agent windows at once, progress bottlenecks on human attention switching. In an October 31 [architecture post](https://mp.weixin.qq.com/s/zoS7GlReWPhfCjENGxXCdg), the DeepSeek Harness team noted that in single-session mode, one person can usually keep up with only 3 to 5 active sessions.

Relying on a single main session with prompts to invoke subagents doesn't produce reliable delegation either. They ran synthetic experiments using roughly 300 simulated group-chat and GitHub CI messages (including about 20 work requests, with simulated time-consuming tools replacing real coding), running each setup 5 times.

With neutral prompts, the single-session model didn't invoke a subagent once across all 5 runs—every task piled up in the main session for the model to do itself. Constant interruptions from incoming messages pushed the p95 task completion time to 29.5 minutes.

**If you want an agent to keep communicating across channels while advancing multiple complex tasks concurrently, you can't expect the model to split itself inside one session. You have to separate "coordination and interaction" from "isolated execution" at the system level, and replace synchronous waiting with full-duplex asynchrony.**

This design currently lives in the prototype plugin `dsh-superagent-prototype` rather than as a released feature in DeepSeek Harness.

## Router and Worker Layers: Hard Isolation via Tool Permissions

A single session gets stuck on the tension between continuity and throughput: cramming every event into one session makes execution serial and pollutes task details; opening a separate session for each item boosts concurrency, but the sessions don't know what another just changed and end up messaging the group independently.

Super-agent's solution splits the system into a persistent Router layer and an isolated Worker layer. The Router aggregates conversations and decisions across all entry points, but by design **does not execute concrete tasks directly—it isn't even given a Bash tool**, handling only external communication and task dispatch.

Workers carry the full toolset with isolated contexts and focus on finishing a single task. They don't spam the user during execution, reporting their conclusions back to the Router only when done.

In the same synthetic experiment, switching to this two-layer architecture dropped p50 task completion time to 12.4 minutes and p95 to 15.7 minutes. Note that the experiment used simulated time-consuming tools instead of real coding, so it didn't cover conflicts from parallel code edits.

Even when the single-session prompt was changed to explicitly instruct "prefer delegation," the model still decided a task was "too small" and did it itself in 1 out of 5 runs, creating a noticeable long tail. Encoding the boundary against hands-on execution into tool permissions is far more reliable than repeating instructions in the prompt.

If every message went through the Router, the coordination layer would quickly jam up. The system first uses deterministic code to filter out irrelevant messages by source and allowlist, sending only events that require semantic judgment to the model.

What saves the bulk of the overhead is direct subscription routing. Once the Router spins up a Worker, the Worker subscribes directly to the corresponding IM topic or PR thread, and subsequent messages in that thread go straight to the Worker programmatically without passing through the Router.

In ablation experiments, removing direct routing yielded similar task completion times, but increased Router decision calls by about 30% and drove total cached-read tokens from 23.23 million to 31.77 million—an increase of roughly 37%.

![Initial dispatch goes through the Router; once subscribed, subsequent messages in the same thread bypass the Router along a direct channel straight to the corresponding Worker](/posts/images/super-agent-async-architecture/super-agent-async-architecture-01.png)

To handle sudden bursts of events, the Router also batches incoming traffic: events that pile up during the previous inference round are automatically merged into the next model call.

In load tests with a real model for the Router and mocked Workers, the trigger rate rose from roughly 1 per minute to about 40 per minute, and the average batch size climbed from 1.0 to 2.8.

Because a single decision often involves multiple model-call rounds, batching raised per-request latency from 2.5 seconds to 3.9 seconds, yet amortized cumulative inference time per decision dropped from 6.4 seconds to 1.6 seconds.

```mermaid caption="Super-agent routing and hard isolation: allowlist filter, Router batching, and thread bypass"
flowchart LR
  FLT["Deterministic Filter<br/>Chat · GitHub CI Allowlist"] -.->|Irrelevant| DROP["Dropped"]
  FLT -->|New Request| RTR["Router Layer<br/>No Bash · Batching"]
  RTR -->|Initial Dispatch| WRK["Isolated Worker<br/>Full Tools · Isolated Context"]
  FLT -->|Subscribed Thread| WRK
  WRK -.->|Report Result| RTR
  class DROP reject
  class RTR warn
  class WRK pass
```

## Making Long-Running Execution Asynchronous So It Never Blocks the Conversation

Another bottleneck of single-session setups is the "half-duplex" pattern of the classic ReAct loop. When the model calls a synchronous `run()` tool, the entire session blocks waiting for the command to finish, and new messages from the user cannot get through in the meantime.

Super-agent turns long-running commands and subtasks into asynchronous `start()` and `stop()` calls. After issuing `start()`, the model immediately receives a "started" acknowledgment, freeing the main loop to keep responding to new instructions.

When the background tool finishes, its result is delivered back as a new event; if a task runs too long, the model can actively halt it by calling `stop()`. This asynchronous mechanism is already implemented in DeepSeek Harness, though it is not enabled by default yet.

![Half-duplex run() blocks new messages while waiting; full-duplex start() moves long-running execution to the background so the foreground stays interactive and collects the receipt on completion](/posts/images/super-agent-async-architecture/super-agent-async-architecture-02.png)

To prevent context-window bloat from piled-up async events, the prototype manages context like a CPU cache in two steps: `Inline` and `Spill`.

When a new event arrives, only the object ID, a summary, and immediate replies are inlined into the window, while oversized content stays outside with a handle to read more.

Following the inlined correlation IDs, the model performs multi-hop **chained recall** on demand—tracing from a group chat message to a Thread, then to the associated Worker and PR review—without loading the entire history at once.

## The Security Boundary You Can't Avoid with Cross-Device Persistence

A local agent goes offline the moment you close your laptop lid. To break free from single-machine lifecycles, the prototype separates compute from state: stateless compute that drives the loop runs in cloud containers, while session state is persisted in a database.

When local environment access is needed, the cloud reaches back on demand to a lightweight stateless daemon on the developer's machine to execute commands (BYOM), bringing both cloud sandboxes and daily dev machines into the workflow.

This connection pattern immediately runs into a security problem: event-driven operation exposes the agent continuously to untrusted external inputs like group chats and issues, while the persistent cloud loop stays connected to the dev-machine daemon holding private code and local credentials.

If the cloud loop is compromised or hit by prompt injection, every connected client machine beneath it is exposed. Even without a compromise, as soon as credentials enter the model's context, there is a risk of leakage.

Until we reach a point where "an agent can invoke credentials without ever touching the credentials themselves," connecting a persistent cloud loop directly back to a daily dev machine remains a high-risk exposure.

**The core trade-off in multi-task agent architecture is paying higher system complexity and security governance costs to eliminate human session-switching overhead.**

Even without building the full Super-agent stack, you can apply three takeaways to multi-agent orchestration right away: enforce hard isolation between coordination and execution through tool permissions rather than prompts alone; make long-running operations asynchronous so they don't block interaction; and move local machines and credentials out of the default trust zone before wiring up external events.
