import { parseFrontmatter } from "@astrojs/internal-helpers/frontmatter";
import { escapeXml } from "./xml-escaping";

type BarRow = {
  label: string;
  value: number;
  valueLabel?: string;
  note?: string;
  highlight?: boolean;
};

type StackedBarRow = {
  label: string;
  values: [number, number];
  totalLabel?: string;
  segmentLabel?: string;
  note?: string;
  highlight?: boolean;
};

type CalloutSpec = {
  label?: string;
  text: string;
};

type LineSeries = {
  name: string;
  values: number[];
  style?: "solid" | "dashed";
};

type BreakevenSpec = {
  index: number;
  value: number;
  label: string;
  shadeAfterLabel?: string;
};

type StackTone = "teal" | "neutral" | "accent";

type StackLayer = {
  code: string;
  title: string;
  description: string;
  tone?: StackTone;
  status?: string;
  dividerAbove?: boolean;
};

type StackGroup = {
  from: number;
  to: number;
  title: string;
  subtitle?: string;
  tone?: StackTone;
};

export type RenderedChart = {
  svg: string;
  caption?: string;
  kindLabel: string;
};

const CANVAS_WIDTH = 760;

function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    if (/[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u.test(ch)) {
      width += fontSize * 1.02;
    } else if (ch === " ") {
      width += fontSize * 0.34;
    } else {
      width += fontSize * 0.6;
    }
  }
  return width;
}

function asRecord(value: unknown, context: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Invalid chart config (${context}): expected object`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid chart config: "${field}" must be a non-empty string`);
  }
  return value.trim();
}

function asOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Invalid chart config: "${field}" must be a finite number`);
  }
  return value;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? value.toLocaleString("en-US") : String(value);
}

function formatAxisTick(value: number, unit: string): string {
  if (unit === "k" || (unit === "" && value >= 1000 && value % 1000 === 0)) {
    return value === 0 ? "0" : `${value / 1000}k`;
  }
  if (unit) {
    const formatted = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, "");
    return `${formatted}${unit}`;
  }
  return formatNumber(value);
}

function niceTicks(maxValue: number, count = 4): number[] {
  if (maxValue <= 0) {
    return [0, 1];
  }
  const rawStep = maxValue / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const niceNorm =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  const step = niceNorm * magnitude;
  const ticks: number[] = [];
  for (let v = 0; v <= maxValue + step * 0.001; v += step) {
    ticks.push(Number(v.toPrecision(10)));
  }
  if (ticks.at(-1)! < maxValue) {
    ticks.push(Number((ticks.at(-1)! + step).toPrecision(10)));
  }
  return ticks;
}

function parseCallout(raw: unknown): CalloutSpec | undefined {
  if (!raw) {
    return undefined;
  }
  if (typeof raw === "string") {
    const text = raw.trim();
    return text ? { text } : undefined;
  }
  const obj = asRecord(raw, "callout");
  return {
    label: asOptionalString(obj.label),
    text: asString(obj.text, "callout.text"),
  };
}

function renderCallout(callout: CalloutSpec, y: number): string {
  const parts: string[] = [];
  parts.push(
    `<rect x="0" y="${y}" width="${CANVAS_WIDTH}" height="30" rx="6" fill="var(--diag-accent-soft)" />`,
  );
  const labelSpan = callout.label
    ? `<tspan font-weight="600" fill="var(--accent)">${escapeXml(callout.label)}</tspan>`
    : "";
  parts.push(
    `<text x="14" y="${y + 19}" class="svg-sans" font-size="12" fill="var(--ink-700)">${labelSpan}<tspan>${escapeXml(callout.text)}</tspan></text>`,
  );
  return parts.join("\n");
}

function renderStackedBarChart(config: Record<string, unknown>): RenderedChart {
  const title = asOptionalString(config.title);
  const caption = asOptionalString(config.caption);
  const noteHeader = asOptionalString(config.noteHeader);
  const seriesRaw = config.series;
  if (!Array.isArray(seriesRaw) || seriesRaw.length !== 2) {
    throw new Error('Invalid stacked-bar chart: "series" must have exactly 2 labels');
  }
  const series: [string, string] = [
    asString(seriesRaw[0], "series[0]"),
    asString(seriesRaw[1], "series[1]"),
  ];

  const rowsRaw = config.rows;
  if (!Array.isArray(rowsRaw) || rowsRaw.length === 0) {
    throw new Error('Invalid stacked-bar chart: "rows" must be a non-empty array');
  }

  const rows: StackedBarRow[] = rowsRaw.map((item, index) => {
    const row = asRecord(item, `rows[${index}]`);
    const values = row.values;
    if (!Array.isArray(values) || values.length !== 2) {
      throw new Error(`Invalid stacked-bar chart: rows[${index}].values must have 2 numbers`);
    }
    return {
      label: asString(row.label, `rows[${index}].label`),
      values: [
        asNumber(values[0], `rows[${index}].values[0]`),
        asNumber(values[1], `rows[${index}].values[1]`),
      ],
      totalLabel: asOptionalString(row.totalLabel),
      segmentLabel: asOptionalString(row.segmentLabel),
      note: asOptionalString(row.note),
      highlight: row.highlight === true,
    };
  });

  const callout = parseCallout(config.callout);
  const hasNotes = rows.some((row) => Boolean(row.note)) || Boolean(noteHeader);
  const labelColWidth = Math.min(
    220,
    Math.max(128, Math.ceil(Math.max(...rows.map((r) => estimateTextWidth(r.label, 12.5))) + 18)),
  );
  const noteColWidth = hasNotes ? 92 : 0;
  const valueLabelPad = 60;
  const plotLeft = labelColWidth;
  const plotRight = CANVAS_WIDTH - noteColWidth - valueLabelPad;
  const plotWidth = Math.max(240, plotRight - plotLeft);

  const maxTotal = Math.max(...rows.map((row) => row.values[0] + row.values[1]));
  const ticks = niceTicks(maxTotal, 4);
  const domainMax = Math.max(ticks.at(-1) ?? maxTotal, maxTotal * 1.04);
  const scaleX = (value: number) => (value / domainMax) * plotWidth;

  const rowStep = 46;
  const barHeight = 26;
  const headerHeight = title ? 38 : 26;
  const plotHeight = rows.length * rowStep + 4;
  const axisBottom = headerHeight + plotHeight + 22;
  const calloutY = axisBottom + 12;
  const totalHeight = callout ? calloutY + 34 : axisBottom + 6;

  const svg: string[] = [];

  // Header & Legend
  if (title) {
    svg.push(
      `<text x="0" y="16" class="svg-sans" font-size="13" font-weight="600" fill="var(--ink-800)">${escapeXml(title)}</text>`,
    );
  }
  const legendRightAnchor = hasNotes ? CANVAS_WIDTH - noteColWidth - 6 : CANVAS_WIDTH;
  const s2Width = estimateTextWidth(series[1], 11.5);
  const s1Width = estimateTextWidth(series[0], 11.5);
  const s2BoxX = Math.round(legendRightAnchor - s2Width - 18);
  const s1BoxX = Math.round(s2BoxX - s1Width - 36);

  svg.push(
    `<rect x="${s1BoxX}" y="6" width="11" height="11" rx="2.5" fill="var(--ink-600)" opacity="0.82" />`,
    `<text x="${s1BoxX + 17}" y="16" class="svg-sans" font-size="11.5" fill="var(--ink-500)">${escapeXml(series[0])}</text>`,
    `<rect x="${s2BoxX}" y="6" width="11" height="11" rx="2.5" fill="var(--diag-teal)" />`,
    `<text x="${s2BoxX + 17}" y="16" class="svg-sans" font-size="11.5" fill="var(--ink-500)">${escapeXml(series[1])}</text>`,
  );
  if (noteHeader) {
    svg.push(
      `<text x="${CANVAS_WIDTH - 4}" y="16" text-anchor="end" class="svg-mono" font-size="11" fill="var(--ink-400)">${escapeXml(noteHeader)}</text>`,
    );
  }

  // Gridlines & ticks
  for (const tick of ticks) {
    if (tick > domainMax) {
      continue;
    }
    const x = Number((plotLeft + scaleX(tick)).toFixed(1));
    const isZero = tick === 0;
    svg.push(
      `<line x1="${x}" y1="${headerHeight}" x2="${x}" y2="${headerHeight + plotHeight}" stroke="${isZero ? "var(--line-strong)" : "var(--line)"}" stroke-width="1"${isZero ? "" : ' stroke-dasharray="3 3"'} />`,
      `<text x="${x}" y="${headerHeight + plotHeight + 18}" text-anchor="middle" class="svg-mono" font-size="10.5" fill="var(--ink-400)">${escapeXml(formatAxisTick(tick, ""))}</text>`,
    );
  }

  // Rows
  rows.forEach((row, index) => {
    const y = headerHeight + 10 + index * rowStep;
    const textY = y + 17;
    const [v0, v1] = row.values;
    const total = v0 + v1;
    const w0 = scaleX(v0);
    const w1 = scaleX(v1);
    const totalLabel = row.totalLabel ?? formatNumber(total);

    svg.push(
      `<text x="${plotLeft - 12}" y="${textY}" text-anchor="end" class="svg-sans" font-size="12.5"${row.highlight ? ' font-weight="600" fill="var(--ink-800)"' : ' fill="var(--ink-700)"'}>${escapeXml(row.label)}</text>`,
    );

    if (w0 > 0) {
      svg.push(
        `<rect x="${plotLeft}" y="${y}" width="${w0.toFixed(1)}" height="${barHeight}" rx="4" fill="var(--ink-600)" opacity="0.82" />`,
      );
    }

    if (w1 > 0) {
      const gap = w0 > 0 ? 2 : 0;
      const segX = plotLeft + w0 + gap;
      const segW = Math.max(0, w1 - gap);
      svg.push(
        `<rect x="${segX.toFixed(1)}" y="${y}" width="${segW.toFixed(1)}" height="${barHeight}" rx="4" fill="var(--diag-teal)" />`,
      );
      const segLabel = row.segmentLabel ?? formatNumber(v1);
      if (segW >= estimateTextWidth(segLabel, 11) + 14) {
        svg.push(
          `<text x="${(segX + segW / 2).toFixed(1)}" y="${textY}" text-anchor="middle" class="svg-mono" font-size="11" font-weight="500" fill="var(--diag-teal-on-fill)">${escapeXml(segLabel)}</text>`,
        );
      }
    }

    const totalX = plotLeft + w0 + w1 + 8;
    svg.push(
      `<text x="${totalX.toFixed(1)}" y="${textY}" class="svg-mono" font-size="11" fill="var(--ink-500)">${escapeXml(totalLabel)}</text>`,
    );

    if (row.note) {
      svg.push(
        `<text x="${CANVAS_WIDTH - 4}" y="${textY}" text-anchor="end" class="svg-mono" font-size="${row.highlight ? "13" : "12"}"${row.highlight ? ' font-weight="600" fill="var(--accent)"' : ' fill="var(--ink-600)"'}>${escapeXml(row.note)}</text>`,
      );
    }
  });

  if (callout) {
    svg.push(renderCallout(callout, calloutY));
  }

  const ariaLabel = escapeXml(caption ?? title ?? "Stacked bar chart");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${totalHeight}" role="img" aria-label="${ariaLabel}">\n${svg.join("\n")}\n</svg>`,
    caption,
    kindLabel: "chart · bar",
  };
}

function renderBarChart(config: Record<string, unknown>): RenderedChart {
  const title = asOptionalString(config.title);
  const caption = asOptionalString(config.caption);
  const unit = asOptionalString(config.unit) ?? "";
  const noteHeader = asOptionalString(config.noteHeader);
  const rowsRaw = config.rows;
  if (!Array.isArray(rowsRaw) || rowsRaw.length === 0) {
    throw new Error('Invalid bar chart: "rows" must be a non-empty array');
  }

  const rows: BarRow[] = rowsRaw.map((item, index) => {
    const row = asRecord(item, `rows[${index}]`);
    return {
      label: asString(row.label, `rows[${index}].label`),
      value: asNumber(row.value, `rows[${index}].value`),
      valueLabel: asOptionalString(row.valueLabel),
      note: asOptionalString(row.note),
      highlight: row.highlight === true,
    };
  });

  const callout = parseCallout(config.callout);
  const hasNotes = rows.some((row) => Boolean(row.note)) || Boolean(noteHeader);
  const labelColWidth = Math.min(
    220,
    Math.max(120, Math.ceil(Math.max(...rows.map((r) => estimateTextWidth(r.label, 12.5))) + 18)),
  );
  const noteColWidth = hasNotes ? 96 : 0;
  const valueLabelPad = 68;
  const plotLeft = labelColWidth;
  const plotWidth = Math.max(240, CANVAS_WIDTH - plotLeft - noteColWidth - valueLabelPad);

  const maxValue = Math.max(...rows.map((row) => row.value));
  const ticks = niceTicks(maxValue, 4);
  const domainMax = Math.max(ticks.at(-1) ?? maxValue, maxValue * 1.04);
  const scaleX = (value: number) => (value / domainMax) * plotWidth;

  const rowStep = 44;
  const barHeight = 24;
  const headerHeight = title ? 36 : 16;
  const plotHeight = rows.length * rowStep + 4;
  const axisBottom = headerHeight + plotHeight + 22;
  const calloutY = axisBottom + 12;
  const totalHeight = callout ? calloutY + 34 : axisBottom + 6;

  const svg: string[] = [];

  if (title) {
    svg.push(
      `<text x="0" y="16" class="svg-sans" font-size="13" font-weight="600" fill="var(--ink-800)">${escapeXml(title)}</text>`,
    );
  }
  if (noteHeader) {
    svg.push(
      `<text x="${CANVAS_WIDTH - 4}" y="16" text-anchor="end" class="svg-mono" font-size="11" fill="var(--ink-400)">${escapeXml(noteHeader)}</text>`,
    );
  }

  for (const tick of ticks) {
    if (tick > domainMax) {
      continue;
    }
    const x = Number((plotLeft + scaleX(tick)).toFixed(1));
    const isZero = tick === 0;
    svg.push(
      `<line x1="${x}" y1="${headerHeight}" x2="${x}" y2="${headerHeight + plotHeight}" stroke="${isZero ? "var(--line-strong)" : "var(--line)"}" stroke-width="1"${isZero ? "" : ' stroke-dasharray="3 3"'} />`,
      `<text x="${x}" y="${headerHeight + plotHeight + 18}" text-anchor="middle" class="svg-mono" font-size="10.5" fill="var(--ink-400)">${escapeXml(formatAxisTick(tick, unit))}</text>`,
    );
  }

  rows.forEach((row, index) => {
    const y = headerHeight + 10 + index * rowStep;
    const textY = y + 16;
    const width = scaleX(row.value);
    const valueText = row.valueLabel ?? `${formatNumber(row.value)}${unit}`;

    svg.push(
      `<text x="${plotLeft - 12}" y="${textY}" text-anchor="end" class="svg-sans" font-size="12.5"${row.highlight ? ' font-weight="600" fill="var(--ink-800)"' : ' fill="var(--ink-700)"'}>${escapeXml(row.label)}</text>`,
      `<rect x="${plotLeft}" y="${y}" width="${width.toFixed(1)}" height="${barHeight}" rx="4" fill="${row.highlight ? "var(--accent)" : "var(--diag-teal)"}" />`,
      `<text x="${(plotLeft + width + 8).toFixed(1)}" y="${textY}" class="svg-mono" font-size="11" fill="var(--ink-500)">${escapeXml(valueText)}</text>`,
    );

    if (row.note) {
      svg.push(
        `<text x="${CANVAS_WIDTH - 4}" y="${textY}" text-anchor="end" class="svg-mono" font-size="12"${row.highlight ? ' font-weight="600" fill="var(--accent)"' : ' fill="var(--ink-600)"'}>${escapeXml(row.note)}</text>`,
      );
    }
  });

  if (callout) {
    svg.push(renderCallout(callout, calloutY));
  }

  const ariaLabel = escapeXml(caption ?? title ?? "Bar chart");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${totalHeight}" role="img" aria-label="${ariaLabel}">\n${svg.join("\n")}\n</svg>`,
    caption,
    kindLabel: "chart · bar",
  };
}

function renderLineChart(config: Record<string, unknown>): RenderedChart {
  const title = asOptionalString(config.title);
  const caption = asOptionalString(config.caption);
  const yUnit = asOptionalString(config.yUnit) ?? "";
  const xLabel = asOptionalString(config.xLabel);

  const xRaw = config.x;
  if (!Array.isArray(xRaw) || xRaw.length < 2) {
    throw new Error('Invalid line chart: "x" must be an array of at least 2 labels');
  }
  const xLabels = xRaw.map((item, i) => asString(String(item), `x[${i}]`));

  const seriesRaw = config.series;
  if (!Array.isArray(seriesRaw) || seriesRaw.length === 0) {
    throw new Error('Invalid line chart: "series" must be a non-empty array');
  }

  const series: LineSeries[] = seriesRaw.map((item, index) => {
    const s = asRecord(item, `series[${index}]`);
    const values = s.values;
    if (!Array.isArray(values) || values.length !== xLabels.length) {
      throw new Error(`Invalid line chart: series[${index}].values must match x length`);
    }
    const style = s.style === "dashed" ? "dashed" : "solid";
    return {
      name: asString(s.name, `series[${index}].name`),
      values: values.map((v, vi) => asNumber(v, `series[${index}].values[${vi}]`)),
      style,
    };
  });

  let breakeven: BreakevenSpec | undefined;
  if (config.breakeven) {
    const rawBe = asRecord(config.breakeven, "breakeven");
    let index: number;
    if (typeof rawBe.index === "number") {
      index = rawBe.index;
    } else if (typeof rawBe.x === "string") {
      index = xLabels.indexOf(rawBe.x);
      if (index === -1) {
        throw new Error(`Invalid line chart: breakeven.x "${rawBe.x}" not found in x labels`);
      }
    } else {
      throw new Error("Invalid line chart: breakeven requires index or x");
    }
    breakeven = {
      index,
      value: asNumber(rawBe.y, "breakeven.y"),
      label: asString(rawBe.label, "breakeven.label"),
      shadeAfterLabel: asOptionalString(rawBe.shadeAfterLabel),
    };
  }

  const customYTicks = Array.isArray(config.yTicks)
    ? config.yTicks.map((v, i) => asNumber(v, `yTicks[${i}]`))
    : undefined;

  const maxValue = Math.max(...series.flatMap((s) => s.values));
  const yTicks = customYTicks ?? niceTicks(maxValue, 4);
  const yMax = Math.max(yTicks.at(-1) ?? maxValue, maxValue) * 1.1;

  const plotLeft = 64;
  const plotRight = 720;
  const plotTop = 46;
  const plotBottom = 232;
  const plotHeight = plotBottom - plotTop;
  const xPad = 56;
  const xStart = plotLeft + xPad;
  const xEnd = plotRight - 24;
  const xSpan = xEnd - xStart;

  const xAt = (index: number) =>
    xLabels.length === 1 ? xStart : xStart + (index / (xLabels.length - 1)) * xSpan;
  const yAt = (value: number) => plotBottom - (value / yMax) * plotHeight;

  const totalHeight = xLabel ? 286 : 266;
  const palette = ["var(--diag-teal)", "var(--ink-700)", "var(--diag-amber)"];
  const svg: string[] = [];

  if (title) {
    svg.push(
      `<text x="0" y="16" class="svg-sans" font-size="13" font-weight="600" fill="var(--ink-800)">${escapeXml(title)}</text>`,
    );
  }

  // Legend laid out right-to-left so it never clips
  let cursorRight = plotRight;
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const s = series[i];
    const color = palette[i % palette.length];
    const textWidth = estimateTextWidth(s.name, 11.5);
    const textX = Math.round(cursorRight - textWidth);
    const lineStart = textX - 28;
    svg.push(
      `<line x1="${lineStart}" y1="12" x2="${lineStart + 22}" y2="12" stroke="${color}" stroke-width="2.4"${s.style === "dashed" ? ' stroke-dasharray="5 3"' : ""} />`,
      `<text x="${textX}" y="16" class="svg-sans" font-size="11.5" fill="var(--ink-600)">${escapeXml(s.name)}</text>`,
    );
    cursorRight = lineStart - 18;
  }

  // Optional breakeven shaded zone
  if (breakeven) {
    const bx = Number(xAt(breakeven.index).toFixed(1));
    svg.push(
      `<rect x="${bx}" y="${plotTop}" width="${(plotRight - bx).toFixed(1)}" height="${plotHeight}" fill="var(--diag-accent-soft)" opacity="0.55" />`,
    );
    if (breakeven.shadeAfterLabel) {
      svg.push(
        `<text x="${plotRight - 10}" y="${plotTop + 18}" text-anchor="end" class="svg-mono" font-size="11" fill="var(--accent)">${escapeXml(breakeven.shadeAfterLabel)}</text>`,
      );
    }
  }

  // Horizontal gridlines & Y ticks
  for (const tick of yTicks) {
    const y = Number(yAt(tick).toFixed(1));
    const isZero = tick === 0;
    svg.push(
      `<line x1="${plotLeft}" y1="${y}" x2="${plotRight}" y2="${y}" stroke="${isZero ? "var(--line-strong)" : "var(--line)"}" stroke-width="1"${isZero ? "" : ' stroke-dasharray="3 3"'} />`,
      `<text x="${plotLeft - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="svg-mono" font-size="11" fill="var(--ink-400)">${escapeXml(formatAxisTick(tick, yUnit))}</text>`,
    );
  }

  if (breakeven) {
    const bx = Number(xAt(breakeven.index).toFixed(1));
    const by = Number(yAt(breakeven.value).toFixed(1));
    svg.push(
      `<line x1="${bx}" y1="${by}" x2="${bx}" y2="${plotBottom}" stroke="var(--accent)" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.7" />`,
    );
  }

  // Draw dashed/reference series first so primary solid line sits on top
  const drawOrder = series
    .map((s, index) => ({ s, index }))
    .toSorted((a, b) => (a.s.style === "dashed" ? -1 : 0) - (b.s.style === "dashed" ? -1 : 0));

  for (const { s, index } of drawOrder) {
    const color = palette[index % palette.length];
    const pathD = s.values
      .map((val, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(val).toFixed(1)}`)
      .join(" ");
    svg.push(
      `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="${s.style === "dashed" ? "2.2" : "2.4"}"${s.style === "dashed" ? ' stroke-dasharray="6 4"' : ""} />`,
    );

    const isConstant = s.values.every((v) => v === s.values[0]);
    s.values.forEach((val, i) => {
      if (breakeven && breakeven.index === i && Math.abs(val - breakeven.value) < 1e-6) {
        return;
      }
      const cx = Number(xAt(i).toFixed(1));
      const cy = Number(yAt(val).toFixed(1));
      svg.push(
        `<circle cx="${cx}" cy="${cy}" r="${s.style === "dashed" ? "4" : "4.5"}" fill="var(--surface)" stroke="${color}" stroke-width="2.1" />`,
      );

      // Avoid clutter on constant lines: label first and last point only
      if (isConstant && i > 0 && i < s.values.length - 1) {
        return;
      }
      const valueText = formatAxisTick(val, yUnit);
      const offsetY = isConstant
        ? i === 0
          ? -12
          : 19
        : i === 0
          ? 21
          : i === s.values.length - 1
            ? 20
            : -13;
      svg.push(
        `<text x="${cx}" y="${(cy + offsetY).toFixed(1)}" text-anchor="middle" class="svg-mono" font-size="11" fill="${color}">${escapeXml(valueText)}</text>`,
      );
    });
  }

  // Breakeven focus marker + pill
  if (breakeven) {
    const bx = Number(xAt(breakeven.index).toFixed(1));
    const by = Number(yAt(breakeven.value).toFixed(1));
    const pillWidth = Math.ceil(estimateTextWidth(breakeven.label, 11) + 22);
    const pillX = Math.max(plotLeft + 4, Math.min(plotRight - pillWidth - 4, bx - pillWidth / 2));
    const pillY = Math.max(plotTop + 4, by - 41);

    svg.push(
      `<circle cx="${bx}" cy="${by}" r="9" fill="var(--accent)" opacity="0.16" />`,
      `<circle cx="${bx}" cy="${by}" r="5.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2" />`,
      `<rect x="${pillX.toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillWidth}" height="26" rx="5" fill="var(--surface)" stroke="var(--diag-accent-border)" />`,
      `<text x="${(pillX + pillWidth / 2).toFixed(1)}" y="${(pillY + 17).toFixed(1)}" text-anchor="middle" class="svg-mono" font-size="11" font-weight="500" fill="var(--accent)">${escapeXml(breakeven.label)}</text>`,
    );
  }

  // X Axis labels
  xLabels.forEach((label, i) => {
    const x = Number(xAt(i).toFixed(1));
    const isFocus = breakeven?.index === i;
    svg.push(
      `<text x="${x}" y="${plotBottom + 22}" text-anchor="middle" class="svg-sans" font-size="12"${isFocus ? ' font-weight="600" fill="var(--accent)"' : ' fill="var(--ink-600)"'}>${escapeXml(label)}</text>`,
    );
  });

  if (xLabel) {
    svg.push(
      `<text x="${((plotLeft + plotRight) / 2).toFixed(1)}" y="${plotBottom + 44}" text-anchor="middle" class="svg-mono" font-size="10.5" fill="var(--ink-400)">${escapeXml(xLabel)}</text>`,
    );
  }

  const ariaLabel = escapeXml(caption ?? title ?? "Line chart");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${totalHeight}" role="img" aria-label="${ariaLabel}">\n${svg.join("\n")}\n</svg>`,
    caption,
    kindLabel: "chart · line",
  };
}

function stackToneColors(tone: StackTone): {
  fill: string;
  stroke: string;
  code: string;
  title: string;
  status: string;
  bracket: string;
  dashed: boolean;
} {
  if (tone === "teal") {
    return {
      fill: "var(--diag-teal-soft)",
      stroke: "var(--diag-teal-border)",
      code: "var(--diag-teal)",
      title: "var(--ink-800)",
      status: "var(--diag-teal)",
      bracket: "var(--diag-teal)",
      dashed: false,
    };
  }
  if (tone === "accent") {
    return {
      fill: "var(--diag-accent-soft)",
      stroke: "var(--diag-accent-border)",
      code: "var(--accent)",
      title: "var(--accent)",
      status: "var(--accent)",
      bracket: "var(--accent)",
      dashed: true,
    };
  }
  return {
    fill: "var(--diag-panel-bg)",
    stroke: "var(--line-strong)",
    code: "var(--ink-500)",
    title: "var(--ink-800)",
    status: "var(--ink-500)",
    bracket: "var(--ink-400)",
    dashed: false,
  };
}

function renderStackDiagram(config: Record<string, unknown>): RenderedChart {
  const caption = asOptionalString(config.caption);
  const title = asOptionalString(config.title);
  const layersRaw = config.layers;
  if (!Array.isArray(layersRaw) || layersRaw.length === 0) {
    throw new Error('Invalid stack chart: "layers" must be a non-empty array');
  }

  const layers: StackLayer[] = layersRaw.map((item, index) => {
    const layer = asRecord(item, `layers[${index}]`);
    const toneRaw = layer.tone;
    const tone: StackTone =
      toneRaw === "teal" || toneRaw === "accent" || toneRaw === "neutral" ? toneRaw : "neutral";
    return {
      code: asString(layer.code, `layers[${index}].code`),
      title: asString(layer.title, `layers[${index}].title`),
      description: asString(layer.description, `layers[${index}].description`),
      tone,
      status: asOptionalString(layer.status),
      dividerAbove: layer.dividerAbove === true,
    };
  });

  const groupsRaw = Array.isArray(config.groups) ? config.groups : [];
  const groups: StackGroup[] = groupsRaw.map((item, index) => {
    const group = asRecord(item, `groups[${index}]`);
    const toneRaw = group.tone;
    const tone: StackTone =
      toneRaw === "teal" || toneRaw === "accent" || toneRaw === "neutral" ? toneRaw : "neutral";
    return {
      from: asNumber(group.from, `groups[${index}].from`),
      to: asNumber(group.to, `groups[${index}].to`),
      title: asString(group.title, `groups[${index}].title`),
      subtitle: asOptionalString(group.subtitle),
      tone,
    };
  });

  const hasGroups = groups.length > 0;
  const hasStatus = layers.some((layer) => Boolean(layer.status));
  const leftColWidth = hasGroups
    ? Math.min(
        186,
        Math.max(
          144,
          Math.ceil(
            Math.max(
              ...groups.map((g) =>
                Math.max(estimateTextWidth(g.title, 12.5), estimateTextWidth(g.subtitle ?? "", 11)),
              ),
            ) + 34,
          ),
        ),
      )
    : 0;
  const rightColWidth = hasStatus
    ? Math.min(
        152,
        Math.max(
          112,
          Math.ceil(Math.max(...layers.map((l) => estimateTextWidth(l.status ?? "", 11))) + 24),
        ),
      )
    : 0;

  const boxX = leftColWidth;
  const boxWidth = CANVAS_WIDTH - leftColWidth - rightColWidth;
  const titleColumnWidth = Math.min(
    132,
    Math.max(88, Math.ceil(Math.max(...layers.map((l) => estimateTextWidth(l.title, 13))) + 14)),
  );
  const codeX = boxX + 16;
  const titleX = boxX + 46;
  const descX = titleX + titleColumnWidth;

  const layerHeight = 48;
  const baseGap = 12;
  const dividerExtraGap = 10;
  let yCursor = title ? 36 : 10;
  const layerBounds: { top: number; bottom: number }[] = [];
  const svg: string[] = [];

  if (title) {
    svg.push(
      `<text x="0" y="16" class="svg-sans" font-size="13" font-weight="600" fill="var(--ink-800)">${escapeXml(title)}</text>`,
    );
  }

  layers.forEach((layer, index) => {
    if (index > 0) {
      yCursor += baseGap;
      if (layer.dividerAbove) {
        const lineY = yCursor + 2;
        svg.push(
          `<line x1="${boxX}" y1="${lineY}" x2="${CANVAS_WIDTH - 4}" y2="${lineY}" stroke="var(--accent)" stroke-width="1" stroke-dasharray="4 4" opacity="0.65" />`,
        );
        yCursor += dividerExtraGap;
      }
    }

    const top = yCursor;
    const bottom = top + layerHeight;
    layerBounds.push({ top, bottom });
    const palette = stackToneColors(layer.tone ?? "neutral");
    const midY = top + 29;

    svg.push(
      `<rect x="${boxX}" y="${top}" width="${boxWidth}" height="${layerHeight}" rx="7" fill="${palette.fill}" stroke="${palette.stroke}"${palette.dashed ? ' stroke-dasharray="5 3"' : ""} />`,
      `<text x="${codeX}" y="${midY - 1}" class="svg-mono" font-size="11" font-weight="500" fill="${palette.code}">${escapeXml(layer.code)}</text>`,
      `<text x="${titleX}" y="${midY}" class="svg-sans" font-size="13" font-weight="600" fill="${palette.title}">${escapeXml(layer.title)}</text>`,
      `<text x="${descX}" y="${midY}" class="svg-sans" font-size="12" fill="var(--ink-600)">${escapeXml(layer.description)}</text>`,
    );

    if (layer.status) {
      svg.push(
        `<text x="${boxX + boxWidth + 16}" y="${midY - 1}" class="svg-mono" font-size="11" fill="${palette.status}">${escapeXml(layer.status)}</text>`,
      );
    }

    yCursor = bottom;
  });

  // Left brackets
  for (const group of groups) {
    const startBound = layerBounds[group.from];
    const endBound = layerBounds[group.to];
    if (!startBound || !endBound) {
      throw new Error(`Invalid stack group range: ${group.from}..${group.to}`);
    }
    const palette = stackToneColors(group.tone ?? "neutral");
    const top = startBound.top + 4;
    const bottom = endBound.bottom - 4;
    const midY = (top + bottom) / 2;
    const bracketX = boxX - 24;

    svg.push(
      `<path d="M ${boxX - 12} ${top} L ${bracketX} ${top} L ${bracketX} ${bottom} L ${boxX - 12} ${bottom}" fill="none" stroke="${palette.bracket}" stroke-width="1.5" />`,
    );

    if (group.subtitle) {
      svg.push(
        `<text x="${bracketX - 12}" y="${(midY - 4).toFixed(1)}" text-anchor="end" class="svg-sans" font-size="12" font-weight="600" fill="${palette.bracket}">${escapeXml(group.title)}</text>`,
        `<text x="${bracketX - 12}" y="${(midY + 13).toFixed(1)}" text-anchor="end" class="svg-mono" font-size="10.5" fill="var(--ink-500)">${escapeXml(group.subtitle)}</text>`,
      );
    } else {
      svg.push(
        `<text x="${bracketX - 12}" y="${(midY + 4).toFixed(1)}" text-anchor="end" class="svg-sans" font-size="12" font-weight="600" fill="${palette.bracket}">${escapeXml(group.title)}</text>`,
      );
    }
  }

  const totalHeight = yCursor + 12;
  const ariaLabel = escapeXml(caption ?? title ?? "Layered architecture diagram");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${totalHeight}" role="img" aria-label="${ariaLabel}">\n${svg.join("\n")}\n</svg>`,
    caption,
    kindLabel: "chart · stack",
  };
}

export function renderDeclarativeChart(yamlSource: string): RenderedChart {
  const { frontmatter } = parseFrontmatter(`---\n${yamlSource.trim()}\n---\n`);
  const config = asRecord(frontmatter, "root");
  const type = asString(config.type, "type");

  switch (type) {
    case "stacked-bar":
      return renderStackedBarChart(config);
    case "bar":
      return renderBarChart(config);
    case "line":
      return renderLineChart(config);
    case "stack":
      return renderStackDiagram(config);
    default:
      throw new Error(`Unsupported chart type "${type}". Expected: stacked-bar, bar, line, stack`);
  }
}
