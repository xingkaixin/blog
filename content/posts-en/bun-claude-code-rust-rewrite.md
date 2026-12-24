---
title: "Why Bun Dropped Rewriting Claude Code in Rust: Rewritten Tests Can't Be Trusted"
summary: "Rewriting Claude Code meant porting its tests too, so Bun built an AOT compiler instead to keep the baseline intact. Before any cross-language migration, inventory which external tests can run unchanged before touching the first file."
coverAlt: "Why Bun Dropped Rewriting Claude Code in Rust: Rewritten Tests Can't Be Trusted"
sourceHash: "8fd9ecefd599d022"
---

In his November 12, 2026 [talk](https://ai.engineer/code/2026/talks/jarred-sumner) at the AI Engineer Code Summit, Anthropic's Bun creator Jarred Sumner explained why they abandoned rewriting Claude Code in Rust.

They had already rewritten Bun in Rust. Later, hoping to cut memory usage and speed up startup for Claude Code running on Bun, they considered porting it to Rust as well, before calling it off.

The difference between the two rewrites came down to the existing tests. Bun's test suite is written in TypeScript, so the exact same tests could run against both the old Zig implementation and the new Rust one. Claude Code is a TypeScript application; switching it to Rust meant porting its tests along with it.

Rewriting the tests alongside the code breaks their independence. When the new code fails, the team first has to figure out whether business logic broke or the test port drifted. Worse, if the new code and the ported test make the exact same mistake, the suite still turns green and the bug slips straight through.

## Leave the Application Code Alone, Keep the Old Tests Intact

The team chose to leave Claude Code's application code untouched and build an AOT compiler for Bun instead, shifting part of the runtime compilation work ahead of time. It is a heavy lift and still in development, yet both Claude Code's and Bun's existing tests can keep running as-is.

The AOT compiler uses TypeScript type information to optimize output. To verify the compiler, the team runs the same program down three paths—JIT, AOT, and a path with type information stripped—and diffs the results directly. Whenever one path diverges, they know right where to look.

Having an agent translate a batch of files across languages is not slow. The hard part is having a ready-made acceptance test suite before work starts. Without one, humans end up checking section by section to make sure the new implementation didn't drop old behavior.

**Before committing to a rewrite, confirm what you can still run for acceptance without changing a single line once the implementation is swapped out.**

## Inventory Which Tests Can Stay Unchanged Before You Start

Switching languages does not always mean rewriting every test. Bun itself already migrated to Rust. The trade-off in the talk happened because Claude Code's primary tests were tightly coupled to TypeScript internals—not because cross-language rewrites never work.

When sizing up rewrite cost in your own repo, separate tests into two groups. Unit tests that import internal objects pinpoint bugs well day to day, but they have to be rewritten the moment class names or function signatures change. External tests that feed inputs through a CLI or HTTP endpoint and only check responses or output files keep running unchanged across languages.

If your repo lacks those external tests, pick your busiest workflow before starting and lock down its input arguments and expected outputs. Run it against the old implementation first, then check whether the same test case passes on the new one without altering expectations. If you can't even wire up a single path, your full-rewrite plan is missing a verification piece.

![The same fixed test cases run against both old and new implementations, exposing behavior differences directly by comparing the two outputs](/posts/images/bun-claude-code-rust-rewrite/bun-claude-code-rust-rewrite-01.png)

When handing a rewrite task to an agent, asking it to translate a whole directory and fill in tests in one go makes the new code and test results hard to review separately. The moment the model is allowed to edit tests too, a failing check can tempt it into adjusting expected values, burying regressions under an all-green run.

Migrate one module at a time and pass in the original inputs and assertions alongside it. Whenever a single commit touches both implementation code and test assertions, pause and inspect that change on its own.

The old implementation may have bugs of its own, so the new version doesn't have to mirror every legacy output. Whenever you intentionally change old behavior, record which rule changed and cite the API contract or incident report behind it, keeping deliberate changes separate from accidental regressions.

Next time someone asks how many days an AI rewrite will take, add a column to the estimate first: which tests can run on the new version without edits. Until that column is filled in, hold off on estimating how long translating the code will take.
