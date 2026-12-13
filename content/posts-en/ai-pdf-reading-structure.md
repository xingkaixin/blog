---
title: "Why Does AI Still Misread Tables When You Hand It a PDF?"
summary: "When AI misreads a PDF table, extraction order, column boundaries, or units outside the table are often already off at input time. Check one key number's header group, unit, and footnote on the source page first, then decide whether to clean up the input or redo the math."
coverAlt: "Why Does AI Still Misread Tables When You Hand It a PDF?"
sourceHash: "db570829a03a81c8"
---

A PDF with only three lines of text clearly renders the header at the very top of the page, yet default text extraction puts the header after the body.

You can reproduce this by building a one-page file from the PyMuPDF 2.1 [official documentation](https://pymupdf.readthedocs.io/en/latest/recipes-text.html#how-to-extract-text-in-natural-reading-order): write `Body text` first, then add the header `Header` and footer `Page 1 of 1`. Calling the default `page.get_text()` outputs:

```text
Body text
Header
Page 1 of 1
```

Switch to coordinate-sorted `page.get_text(sort=True)` and the header moves back ahead of the body. What you see on screen follows coordinates; default text extraction follows write order.

Reading order is only the mildest misalignment. In plain-text or table-extraction pipelines, AI most often misreads tables because header groups, column boundaries, units outside the table, or footnotes get dropped at input time. When a conclusion looks suspicious, check those items against the original page first, then decide whether to fix the input or redo the calculation.

## Where Table Misreads Usually Happen

PyMuPDF's [table extraction section](https://pymupdf.readthedocs.io/en/latest/recipes-text.html#how-to-extract-table-content-from-documents) notes that many tables in PDFs are just text arranged to look like a grid. Even when a file includes auxiliary structure, parsers still have to re-detect table boundaries and column edges before reading text by coordinates.

In its [document parsing model release post](https://jina.ai/news/jina-ocr-v1-faster-document-parsing-on-low-budget-gpus/), Jina likewise evaluates text recognition, table structure, and reading order as separate dimensions. Even if every character is read accurately, mis-cut row or column boundaries still land numbers in the wrong column.

Take this sample revenue table (unit: 10,000 RMB):

| Item | Group | Parent Company | Parent Company |
| --- | --- | --- | --- |
| Year | 2025 | 2024 | 2025 |
| Revenue | … | 100 | 120 |

Two columns in the table both say "2025": the left belongs to the Group and the right belongs to the Parent Company. If parsing drops the upper "Parent Company" group header, 120 turns into an isolated "2025 revenue: 120." Use that for Group revenue and the number hasn't changed, yet the reporting scope is already wrong.

With merged cells or long text wrapping inside a cell, parsers can split one row into two or fuse adjacent columns together, causing values to drift across columns.

Units placed outside the table get dropped just as easily during extraction. "10,000 RMB" sits outside the table while 120 sits inside a cell; extracting cells alone won't carry the unit along.

When turning the table into CSV, you can name the column "Parent Company · 2025 (10,000 RMB)" or add a separate column for the unit. For downstream calculations, the field carries its own scale so nothing has to guess from the size of the number.

![Folding the currency unit from outside the original table into a structured header so each value stays bound to its entity, year, and scale in the same column](/posts/images/ai-pdf-reading-structure/ai-pdf-reading-structure-01.png)

Footnotes at the bottom of a table are another kind of out-of-table scope note. If "Parent Company · 2025" carries a note saying "excluding discontinued operations," then the 20% increase computed from 100 and 120 is only an arithmetic result. Before citing it, you still need to check whether the 2024 column uses the same scope.

## The Right Order for Checking AI Table Conclusions

Documents sent to AI don't always go through plain-text extraction alone. Take Claude's [native PDF support documentation](https://platform.claude.com/docs/en/build-with-claude/pdf-support): the system feeds both page images and extracted text into the model. With this kind of hybrid input, looking only at the final number won't tell you whether the error came from image reading, text extraction, or arithmetic.

To pinpoint the issue, ask the model to show its basis first. When AI gives a conclusion like "revenue grew 20%," have it also list the source numbers used in the formula, along with the row name, column name, unit, and source page.

When flipping to the source page to find the original table, watch for page-number offsets first. After the cover and table of contents take up the first few pages, the PDF viewer's page count often differs from the printed page number; Claude's docs also recommend using the PDF viewer's page number directly in prompts. If the page number doesn't match, search by table title or row name instead.

Once you find the original table, look only at that page first—if the table spans pages, flip back to the header page—and set the rest of the report aside for a moment. Check against the original table whether 100 and 120 shifted columns, whether an out-of-table unit was missed, and whether the scope in the table footnotes matches.

If your tool exposes the underlying parsed text, compare it side by side with the original page to tell missing input apart from bad math. Most products don't expose parsing logs, and you shouldn't substitute by asking the model to "transcribe the table you just read." A transcription is freshly generated output and cannot reconstruct what the model originally took in.

**When you don't have parsing logs, checking the model's stated basis against the original page is enough: if the grouping, unit, or footnote is off, clean up the input; only redo the math once all of those line up.**

After checking, save the original answer, the source page, and the corrected result together. For tables you calculate from repeatedly, save the original PDF page and the original prompt alongside the CSV that includes full header groups and units. Later, when you switch years, adjust the scope, or benchmark another tool, your baseline stays intact.
