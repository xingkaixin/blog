---
title: "Robinhood's Data PRs: Three-Layer Review Catches Unregistered Downstream Jobs"
summary: "Robinhood auto-merges about 60% of its data pipeline PRs and cuts manual review workload by 75%. Scripts enforce deterministic rules, an agent catches lineage gaps, and humans decide on sensitive or uncertain changes."
coverAlt: "A green CI check doesn't guarantee downstream compatibility—writes still fail when an unregistered table has a narrower column type"
sourceHash: "761168ca4b9fafbf"
---

A data pipeline PR widened a table column from `INT` to `BIGINT`. CI was completely green, and none of the registered downstream dependencies reported errors.

While scanning the repository, a review agent traced the data flow and found an unregistered job. It read that column and wrote it into another table whose column was still `INT`—as soon as upstream wrote an out-of-range value, the downstream job would fail.

This example comes from Robinhood engineer Chetas Joshi's [talk](https://ai.engineer/code/2026/talks/online-robinhood-review) at the AI Engineer Code Summit.

According to numbers shared in the talk, as of August 31, 2026, the team auto-merges around 60% of its data pipeline PRs and has cut manual review workload by 75%. Even at that rate, the type change above was still stopped.

Searching the repo only proves the logic exists in code—it cannot confirm the job is still running in production. Once an engineer verified the job was indeed active, the team updated the downstream destination table first and merged the upstream PR afterward.

What makes 60% auto-merge possible without letting this failure slip through is splitting review into three layers: scripts verify deterministic facts, an agent searches the repository to catch lineage gaps, and humans always make the call on production status checks plus sensitive or uncertain changes.

## Splitting Review into Three Layers: Scripts, Agent, and Humans

```mermaid caption="Robinhood's three-layer data pipeline PR review routing"
flowchart LR
  S["1. Script Hard Checks<br/>Fields · Owner · Lineage"] -.->|Any check fails| BLK["Blocked Outright"]
  S -->|All pass| A["2. Agent Repo Search<br/>Trace Unregistered Jobs"]
  A -.->|Sensitive / Meaning / Unsure| HUM["3. Human Sign-Off<br/>Verify Live Prod Status"]
  A -->|Compatible Routine PR| AUTO["Auto-Merge<br/>~60% of PRs"]
  class BLK reject
  class HUM warn
  class AUTO pass
```

Everything with a deterministic answer from an authoritative system goes to scripts. Whether a new column exists, whether a table has an owner and sensitive-data tags, and whether registered downstream consumers remain compatible are all hard checks. These facts have one unambiguous answer: fail any of them and the PR is blocked outright, with no need to let a model guess.

Where scripts fall short, the review agent reads the diff and the repository. It follows references through the codebase, surfaces consumers missing from the lineage system, and flags which destination table will break.

In the version shown in the talk, however, the agent only reads the repository and cannot query the live production catalog or lineage system. Risks inferred from code are leads, not confirmed production facts.

Because a repo-only view has blind spots, the 60% that auto-merge are strictly compatible or routine changes that won't break downstream consumers. Anything involving sensitive-data permissions, migrations that change a dataset's business meaning, or cases where the agent isn't sure goes to a human. A PR only merges automatically if it avoids all three and passes both earlier layers.

**Auto-merge requires verifiable pass criteria first, along with a clear line for which decisions only a human can make.**

![Three-layer split: scripts verify registered metadata, the agent traces unregistered downstream consumers across the repo, and humans confirm whether production jobs are active](/posts/images/robinhood-data-pr-review/robinhood-data-pr-review-01.png)

## Blind Spots on Both Ends of a Repo-Only View

Finding a job in the repo that writes to a downstream table doesn't prove it is still running in production. Conversely, finding nothing in the repo doesn't mean no ad-hoc query or dashboard outside the codebase is reading that table. That is why auto-merge can only cover low-risk, compatible changes and cannot vouch for high-risk ones.

An agent's review output shouldn't vouch for every downstream consumer with a blanket "no consumers found." It needs to state where it searched, what it found, and where it lacks evidence.

A bare "approved" isn't very useful—it could mean the change is genuinely simple, or it could mean context outside the repo was missed. Spelling out the scope of the check and the unverified facts tells the human reviewer exactly where to look next.

## For Small Teams, Track Two Types of Errors First

If you want to try this on your own team, start with one recurring PR type that has clear rules and list everything you normally check before approving it. Keep what existing checks can answer directly in scripts, leave what an owner must sign off on with humans, and only after drawing those two boundaries hand the middle search work to an agent.

During the pilot, keep human review in place and log two kinds of mistakes: changes that should have been blocked but slipped through, and safe PRs that were unnecessarily escalated to a human. If you only count missed bugs, the system will escalate everything it is slightly unsure about—your review queue won't get any shorter, and every PR will just gain another block of AI commentary.

Tuning the system against those two failure modes works far better than tracking a single accuracy number. Escapes usually call for adding a check to scripts or rules; unnecessary escalations usually mean missing context, calling for broader search scope or an adjusted escalation threshold. Collapsing both into one number makes it hard to tell which side to fix.

You don't need to copy Robinhood's current architecture—the talk noted that even their script layer and agent layer still run separately. Smaller teams are better off starting with a checklist for one category of PRs.

That 60% figure is the outcome one data pipeline team achieved, not a target anyone else should adopt upfront. Collect enough examples of both error types during the pilot before deciding where to cut back on manual review—and anywhere reliable evidence is missing, keep a human verifying it.
