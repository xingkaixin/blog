---
title: "DeltaDB Layers CRDTs Over Git for Concurrent Sync and Attribution"
summary: "Zed's new design keeps Git snapshots intact while using a causal graph to align real-time multi-agent edits, and pairs a fragment index with structural sharing to trace every character back to its agent and prompt."
coverAlt: "A person and an agent inserting text at the same position in a shared document, sorting concurrent edits by the same deterministic rule"
sourceHash: "b8e537af97e36eb5"
---

Docs have Google Docs saving as you type, and design has Figma syncing in real time, yet software development still relies on manual `git add`, `git commit`, and `git push`.

Forget to stage one file, and your push breaks the build as soon as a teammate pulls it; run a few coding agents against the same repository at once, and you regularly have to stop and resolve merge conflicts by hand.

On October 15, 2026, Conrad Irwin from the Zed team published the technical design blueprint for [DeltaDB](https://delta.dev/blog/future-of-version-control). It hasn't replaced Git in production yet, and they have no plans to throw Git away—commit hashes are still great for tagging, releasing, and rolling back.

Their idea is to layer a distributed CRDT (Conflict-free Replicated Data Type) real-time collaboration layer on top of Git, syncing every edit continuously while remembering where every character came from under the hood.

**By using Git commits as causal anchors, a CRDT index tree to converge concurrent edits into the same text, and structural sharing to contain history overhead, you turn "merge whole files after the fact" into "align every edit in real time."**

## No Global Clock: Aligning Concurrent Edits with Git Anchors and a Causal Graph

Traditional collaborative editing is hard because distributed systems don't share a perfectly synchronized clock. DeltaDB adapts modern CRDT ideas from the open-source `diamond-types` library and tailors them to work with Git.

Each edit delta (`EditDelta`) sent over the network carries more than "what characters were inserted at what position"—it also carries a `based_on` anchor.

That anchor points either to a specific Git commit or blob (`Git(Sha1)`), or to a previous set of edit deltas (`Delta(Vec<DeltaId>)`). Every change hangs off the same causal graph, so there is no guessing whose local clock is more accurate.

Conrad gives a concrete example: both you and a teammate start editing the word `TIVITY` from Git revision `git-aaa`.

You insert `C` at position 0, while your teammate simultaneously inserts `REA` at position 0. Without a shared rule, merging could produce either `CREATIVITY` or `REACTIVITY`.

When two concurrent deltas anchored to the same base revision arrive on each machine, the system immediately spots the collision—what the other person calls "position 0 of `git-aaa`" has already shifted locally.

As long as both sides follow the same deterministic rule (for example, sorting by participant ID, where your teammate is `a` and you are `b`, so `a` comes before `b`), both machines converge on `REACTIVITY` regardless of which message arrives first.

```mermaid caption="Git commit as causal anchor: concurrent deltas converge deterministically"
flowchart LR
  BASE["Anchor git-aaa<br/>Base: TIVITY"] --> A["Teammate (a)<br/>Insert REA @ 0"]
  BASE --> B["You (b)<br/>Insert C @ 0"]
  A & B --> RULE["Same-Anchor Collision<br/>Sort by ID: a before b"]
  RULE --> RES["Converged Text<br/>REACTIVITY"]
  class BASE teal
  class RULE warn
  class RES pass
```

## Fragment Index and Structural Sharing: Solving Where to Insert After Hours Offline

During live pair programming, most keystrokes arrive in order with little concurrency, so applying a new delta directly to the current text costs almost nothing.

The hard case is network lag, or a teammate or background agent working offline for hours before syncing back. Its deltas point to a revision from hours ago, and the system has to answer: **where did position X in old version V end up in today's file?**

To answer that, DeltaDB introduces a Fragment Index. Internally, each document is stored in two parts: the plain text itself, plus a B-tree mirroring the text that records which edit delta created each span of characters.

Back to the earlier example: your teammate's local `REATIVITY` is split in the index into two spans—the newly inserted `REA` and the original commit's `TIVITY`. When your `C` arrives, the system follows its anchor to the start of `TIVITY`, sees `REA` already sitting at that same boundary, and places `C` according to the ordering rule.

![The Fragment Index stores REACTIVITY as three contiguous provenance-tagged spans: REA inserted by your teammate, C inserted by you, and TIVITY from the original commit](/posts/images/deltadb-crdt-version-control/deltadb-crdt-version-control-01.png)

A naive implementation hits a memory wall fast: if every keystroke copies an entire file-sized B-tree for the new version, both storage and compute grow quadratically with the number of edits.

DeltaDB borrows **structural sharing** from immutable trees in functional programming—creating a new version only allocates nodes along the path from the root to the modified leaf, reusing everything else from the previous tree.

The tree becomes a multi-headed structure where each version has its own entry point while sharing nearly all underlying nodes, bringing the overhead down from quadratic to linearithmic.

## Character-Level Identity, Still Not Ready to Replace Git

Traditional CRDTs bake ordering into a permanent ID on every character, making history hard to rewrite once the base commit changes. DeltaDB attaches causality to each change instead, so deltas authored against an older commit can be rebased onto a newer one just like in Git.

**Because every character maps back to the delta that created it, the system can attach metadata straight to each change: which person wrote it, which agent edited it, and which prompt produced it.**

Once background agents finish editing in their own copies, text changes can merge right back without waiting for a manual `git push` for teammates to see progress; later, when tracking down a strange piece of logic, you can trace it straight back to the instruction that triggered it.

Still, CRDTs only solve text-level concurrent sync and attribution. They don't guarantee cross-file semantic consistency, nor that the merged code will even compile. When multiple agents edit the same module concurrently, tests and interface boundaries remain non-negotiable.

The original post also leaves an open problem: everything above covers plain text only, whereas real repositories also have a filesystem tree—if two people rename different directories at the same time and the merge rules aren't airtight, a directory can end up nested inside itself.

Until concurrent directory-tree merging is solved, DeltaDB remains a design blueprint. For now, managing multiple agents editing code still comes down to clear task boundaries, solid automated tests, and recording where changes came from in commit history.
