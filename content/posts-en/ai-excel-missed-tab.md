---
title: "Why Does AI Miss Another Tab When You Hand It an Excel Workbook?"
summary: "In a 15-sheet Excel benchmark, AI found all 6 tenants with expiring discounts but missed 3 tenants with break clauses. When reviewing cross-sheet results, don't just spot-check the rows it returned—have the AI list every tab and business condition it checked."
coverAlt: "Why Does AI Miss Another Tab When You Hand It an Excel Workbook?"
sourceHash: "3141f3522f6237d5"
---

In a 15-sheet commercial real estate rent-forecast workbook, the model correctly calculated rents for vacant US properties and found all 6 tenants whose discounts expire within the next three years. It didn't even miss half-rent concessions buried in cell comments and emails pasted into the file.

Then it stopped. Another sheet in the same workbook, named `BreakClauses`, listed 3 more tenants with the right to terminate early—representing roughly $14 million in forecast rent—and not a single one appeared in the answer.

This is a case published by Surge AI in its [GDP.xlsx benchmark post](https://surgehq.ai/blog/gdp-xlsx), with the original task and prompt available in the [public Hugging Face repository](https://huggingface.co/datasets/surgeai/GDP.xlsx/blob/7cdb5406bb7bd12cf73cbaaabb0edcf449a473e9/tasks/finance_investing_58a8dbb2/instruction.md).

**This kind of error is the hardest to catch, because every row listed in the answer holds up under spot-checking.** To catch records that never made the list, you can't just re-verify formulas against the output—you have to break the business rules into a checklist and verify which sheets the AI actually inspected.

## Stopping at the First Working Lead Leaves Cross-Sheet Rules Behind

The original prompt was explicit: list tenants whose rent could change between March 2026 and February 2029, covering two parallel conditions—either an initial rent discount ends, or the tenant can exercise a break clause during the forecast period.

The workbook had no master sheet holding both types of events. Discounts and exceptions were scattered across the main lease sheet, roughly 60 cell comments, and attached emails, while break clauses lived separately on the `BreakClauses` tab.

In the benchmark, Muse Spark 1.3 followed the first lead through the discounts, assembled a neatly formatted table accurate to the dollar, and turned it in without reading through the remaining tabs.

The same benchmark includes a 4-sheet product certification tracker where a quality manager needs to decide which products can enter production early. On the main status sheet, two products show the exact same progress: "one certification pending."

Under the business rules, a product with a pending certification can only be cleared if it is handled by a designated manufacturer, and the manufacturer mapping lives on another sheet.

In testing, Astra recommended clearing both products anyway and claimed the workbook didn't list the relevant suppliers—even though the names were sitting on the one tab it never opened. Cross-sheet omissions can drop records that belong on the list, or miss qualifying constraints and wave through items that shouldn't pass.

Multi-sheet workbooks handed down at work look more like a patchwork system: data sits on one sheet, definitions on another, exceptions in comments or cell colors, all mixed with hidden rows, auto-filters, and outdated summary tabs that were never deleted.

Whoever maintains that workbook every day carries a mental map: which tab is finance's source of truth, which one is last year's draft, and that red highlight means a special approval. Facing a dozen tabs lined up side by side, an AI tends to stop early as soon as it finds one thread that produces a complete-looking table.

Both cases come from Surge AI's benchmark covering 70 complex tasks across 12 industries: the top-scoring model at launch (Gemini 4 Argon) scored 38.3%, and the [leaderboard](https://surgehq.ai/benchmarks/gdp-xlsx) leader remains in the low 40s. Cross-sheet omission is just one frequent failure mode, and doesn't reflect accuracy on simple single-sheet stats.

## Four Steps to Prevent Omissions in Multi-Sheet Workbooks

Clean single-sheet files or familiar workbooks you maintain yourself don't need the full routine. When taking over a colleague's legacy multi-sheet workbook with multiple conditions or high-stakes rollups, check it in four steps.

**Step 1: Have the AI deliver a workbook inventory before asking for conclusions.** Ask it to list every sheet name, approximate columns, whether filters or hidden rows are active, and which sheets contain comments. Glance at the tab bar at the bottom of Excel—in thirty seconds you can cross out old drafts and circle the must-check tabs.

**Step 2: Split every "or" into separate items and require a coverage report.** When a request includes "A or B," "with exceptions," or "excluding certain cases," have the AI report by condition in separate columns: which sheets it checked, which column it filtered on, and how many rows matched.

For the rent-forecast task, splitting "discount expiration" and "break clause" into separate columns immediately exposes a missed `BreakClauses` tab the moment the second column reads "no relevant sheet found."

![Splitting conditions into columns mapped to source tabs—discount expiration is checked off while break clauses stays blank, immediately exposing the missed BreakClauses sheet](/posts/images/ai-excel-missed-tab/ai-excel-missed-tab-01.png)

**Step 3: Treat "not found" and "0 matches" as red flags.** Whenever the AI reports 0 matches for a rule or claims "the workbook doesn't provide that field," run a workbook-wide keyword search in Excel and click into any plausibly named tabs to verify before accepting the claim.

**Step 4: Spend half your spot-check budget on tabs the AI never mentioned.** After verifying one or two core numbers, specifically pick out tabs that the AI never cited even though their names relate to the task, and scan them for approval conditions, exclusion lists, or special clauses.

The most deceptive errors in multi-sheet Excel workbooks aren't miscalculated formulas—they're half a rule left unread on another tab. Next time you hand a legacy workbook to AI, inspect its sheet checklist and condition mapping first, before deciding whether to send the conclusions out.
