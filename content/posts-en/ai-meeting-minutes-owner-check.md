---
title: "AI Meeting Minutes Listed You as the Owner—How Do You Check Who Decided That?"
summary: "Once AI meeting minutes land in a team chat, they become the default record of who owns what. Shared room mics and mid-meeting reversals often pin tasks on the wrong person. Jump back to the original audio, listen ten-plus seconds before and after, and check speaker labels to verify in two minutes."
coverAlt: "AI Meeting Minutes Listed You as the Owner—How Do You Check Who Decided That?"
sourceHash: "5002e66d6f3b9cf1"
---

According to figures disclosed in Feishu's [AI meeting minutes overview](https://www.feishu.cn/content/article/7577317993749269689), XPeng generated 160,000 AI meeting summaries across all of 2024 and over 630,000 in the first half of 2025. Minutes after a meeting ends, the summary and action items hit the group chat, and some tools let you turn them into assigned tasks with one click.

Once those minutes land in chat, they become the team's default basis for ownership and accountability.

Seeing your name on the action-item list doesn't mean the meeting actually assigned that task to you. **When a new AI-generated task shows up under your name, don't rush to accept it, and don't argue over the text alone—jump straight back to the original recording to verify who said it and what was actually decided at the end.**

## Where Owner Attribution Usually Goes Wrong

Turning a remark in a conference room into an "Owner: So-and-so" line in a group chat goes through three stages—audio segmentation, transcription, and summarization—and most mistakes happen in the first and third.

The first failure point is misidentifying the speaker. Tencent Meeting outlines its backend pipeline in its [voiceprint recognition help documentation](https://meeting.tencent.com/support/topic/2238/index.html): audio first goes through speaker diarization to split it into single-speaker segments, and each segment is matched against registered voiceprints in a candidate pool, attaching a name only when the match crosses a threshold.

When several people speak around one laptop or conference mic, the system already struggles to keep voices separated. If someone hasn't registered a voiceprint—or isn't in the candidate pool of attendees, invitees, and frequent conference-room devices—the system either leaves the speaker unnamed or attributes their words to someone else sharing the mic.

The [Feishu Minutes Help Center](https://www.feishu.cn/hc/zh-CN/articles/812241214493-%E5%9C%A8%E5%A6%99%E8%AE%B0%E4%B8%AD%E9%87%8D%E6%96%B0%E8%AF%86%E5%88%AB%E8%AF%B4%E8%AF%9D%E4%BA%BA) specifically built a "re-identify speakers" feature to untangle multi-speaker shared-mic recordings. Once the underlying speaker label is wrong, even the most accurate LLM can only assign what Person A agreed to onto Person B.

The second failure point is flattening tentative remarks and work-in-progress discussion into final decisions. Saying "I'll check with the vendor on their schedule first" is very different from saying "I'll own delivering this." To stay concise, summaries routinely strip qualifiers like "check first" or "if there's time," leaving only a name and an action verb.

It is just as common for a tentative plan from the first half of a meeting to be overturned before the call wraps up. The fact that Feishu highlights "summary optimization for reversed conclusions" in its product notes shows how easily models pull already-discarded arrangements into the action list.

## Three Steps to Verify an AI Action Item

**Step 1: Jump from the action item back to the audio, and listen ten-plus seconds before and after.** Tencent Meeting's [Smart Review](https://meeting.tencent.com/support/topic/2228/index.html) lets you click any sentence in the summary or transcript to jump straight to the original audio, and Feishu Smart Minutes likewise links action items back to the source transcript.

Once you jump there, don't listen only to the highlighted sentence. Rewind ten to twenty seconds to see if there were qualifying conditions, and listen past it too. If you suspect the decision changed later in the meeting, search the transcript by keyword or scrub straight to the wrap-up at the end.

![The summary highlights a single line, while earlier remarks may limit the task scope and later remarks may hand the task off to someone else.](/posts/images/ai-meeting-minutes-owner-check/ai-meeting-minutes-owner-check-01.png)

If the page says review or transcripts aren't enabled, follow Tencent Meeting's workflow and send the link to the meeting host to turn them on. If the minutes were generated in text-only "no-recording" mode and there's no audio to replay, clarify the task in the group chat right away instead of sorting out a dispute after work begins.

**Step 2: Check whether the voice on the recording actually matches the speaker label.** If the voice isn't yours, don't just edit the line forwarded to the group chat. Leaving the wrong speaker tag in the transcript means anyone searching historical minutes later will still find that item under your name.

The Feishu desktop client lets owners and editors run "re-identify speakers" on minutes within 30 days, and the minutes owner can also hover over an avatar to reassign an individual segment. If you don't have edit permissions, ask the minutes owner to fix it.

**Step 3: Clarify the boundaries in the group chat against what was actually said.** If you only offered to "check on progress," quote the minutes and correct the exact action and deadline. If nobody actually committed to the task on the call, flag it in the chat and ask to reassign ownership. If you did agree to take it on, simply add the deliverable criteria from the original discussion.

## Simple Habits to Prevent Errors When Sharing Notes and Running Meetings

Before forwarding AI minutes to the group chat, whoever shares them should skim the action-item owners and any points where decisions flipped late in the call. Keep cloud recording turned on for cross-team handoff meetings—some tools can generate notes without saving a recording, which feels convenient until a disagreement comes up and nobody can replay the source audio.

Teams that frequently share a conference-room mic can turn on voiceprint recognition in [Feishu](https://www.feishu.cn/hc/zh-CN/articles/679093019875-%E4%BD%BF%E7%94%A8%E5%A3%B0%E7%BA%B9%E8%AF%86%E5%88%AB%E5%8A%9F%E8%83%BD) or Tencent Meeting using both admin and personal opt-in settings. When assigning key tasks, say the person's name out loud—once the name is in the transcript, you still have a text record even if speaker diarization slips.

Menu locations shift from version to version across tools, but the verification habit stays the same. Even when you click back and find the recording matches the minutes word for word, those few dozen seconds are worth it—at least the whole team moves forward on confirmed words rather than an ownership chart guessed by a model.
