---
title: "Subagent Handoffs Drop Premises: When to Split, When to Merge?"
summary: "Serial subagent handoffs often drop version premises and exclusion reasons, while folding them into the main loop risks skipping steps with existing tools. Separate broken paths from missing rules first, then run repeated trials on one high-frequency pair to compare latency and error rates."
coverAlt: "Subagent Handoffs Drop Premises: When to Split, When to Merge?"
sourceHash: "5e7f513d9472ffd3"
---

A company built a customer support assistant with a dozen specialized subagents, each maintained by a different business team, with the platform team adding a coordinator on top. After launch, responses felt inconsistent in tone, and users waited longer.

Anthropic described this case in an October 22 [article](https://claude.com/resources/articles/building-agents-when-to-fold-subagents-into-your-main-agent-loop), then documented an attempt in the opposite direction.

In a sample customer support agent, they folded the shipping subagent back into the main loop. Responses got faster, but a workflow that used to pass started failing. The main agent already had an order lookup tool, so when a shipping issue came up, it checked the order and answered directly, skipping the step that asks for the delivery date.

Splitting and merging fail in opposite ways: splitting risks dropping premises across session boundaries, while merging risks letting the main loop skip steps with tools it already has. Splitting agents along org-chart lines looks convenient, yet whenever a request has to consult several pieces of data in sequence, the steps still wait on one another—opening more sessions will not let them start earlier.

Whether to split comes down to how context is shared: if steps repeatedly read the same set of materials, fold them back into the main loop; split out subagents when you need parallel research or need to isolate intermediate results.

## Handoffs Easily Drop Premises

Subagents run in separate sessions, so the files they read and the dead ends they hit are not automatically visible to the main agent. If an upstream agent hands back only a one-line conclusion without organizing what it checked, the downstream agent neither knows why that choice was made nor which steps still need verification.

For example, if the upstream agent only passes back "use option 3" and leaves out the dependency versions, the reasons options 1 and 2 were ruled out, and the path to the research notes, the downstream agent has no idea why the other options were rejected when an error pops up—and will treat the old conclusion as a universal premise when dependencies get upgraded.

Move from state handoffs in online customer support to a shared local coding workspace, and file handoffs hit the exact same snag. Write the detailed elimination trail into its own file, and keep the summary down to the conclusion, versions, and file paths; before taking over, follow the path to verify the key premises instead of hauling the entire intermediate trace into the new session.

Even a clear file path does not guarantee the file can be opened. If the upstream and downstream agents do not share the same workspace, or if the sub-session wipes its temporary directory on exit, the path still breaks.

Tweaking the handoff prompt will not fix a broken path; outputs have to live in a shared directory both sides can reach. If the original files are still changing, both the summary and the notes need to mark which revision they refer to, so nobody uses new edits to explain an old conclusion.

![Open the research notes before taking over to confirm the summary and source notes match the same revision](/posts/images/subagent-context-handoffs/subagent-context-handoffs-01.png)

## Fold Frequent Co-Readers Into the Main Loop; Split Subagents for Isolation

If planning and implementation keep reading the same set of materials—and every handoff forces you to restate dependency versions and exclusion reasons—merging them back into one main loop is more reliable.

Folding into the main loop does not mean stuffing every rule into the opening prompt. In Anthropic's post, the steps that used to belong to the subagent were turned into on-demand Skills, loaded only when the agent reaches that stage. Rules stay maintained in separate files, and the next step no longer has to restate what was already checked.

Sharing a session still does not guarantee nothing gets lost or skipped. Long conversations trigger context compaction, which can drop earlier notes, and the model can still overlook instructions it just loaded. Once that customer support agent was merged, the main agent answered straight from the order tool and still skipped asking for the delivery date.

Splitting out subagents pays off when independent research threads can run in parallel, when a single tool call returns bulky intermediate output that should be isolated, or when a single session's context grows long enough to degrade quality.

Sub-sessions separate conversation history, not tool permissions. A fresh session cannot see what the main session read, yet which directories and APIs it can touch still comes down to tool configuration. To restrict access, tighten tool permissions directly—splitting out a subagent is not a security boundary.

When logs show a downstream agent reopening files the upstream agent already read, do not rush to label it redundant overhead. It may be checking whether the file changed, or it may never have received the handoff path and version in the first place.

You do not need to dismantle every subagent at once. Start with the single pair that hands off most frequently and keeps backfilling background context. Pin the model, run the same batch of high-frequency tasks several times before and after merging, count follow-ups and re-reads in total latency, and compare error rates side by side.

**Separate whether the material never arrived from whether steps were still skipped after it arrived, then decide whether the next pair needs better handoff artifacts or belongs in the main loop.** When paths break, fix the shared directory and version tags; when the agent skips steps despite having full context, write the missed step into the execution rules.
