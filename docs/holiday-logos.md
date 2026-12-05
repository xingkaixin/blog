# 节日 Logo 年度维护

日期在 [`config/holiday-logos.json`](../config/holiday-logos.json) 维护，按 `Asia/Shanghai` 匹配；不提供网页设置页，不提供 SVG 下载入口。

## 固定规则

三个生日为固定公历日期：

| 日期  | Logo ID           | 名称     |
| ----- | ----------------- | -------- |
| 05-04 | `father-birthday` | 父亲生日 |
| 07-12 | `mother-birthday` | 母亲生日 |
| 12-05 | `birthday`        | 我的生日 |

- **不收录**：青年节和站点周年。
- **年度更新**：每年补充下一年的 `annualDates`，核对除夕、春节、元宵、春分、清明、端午、夏至、七夕、秋分、中秋、重阳、冬至 12 项（四季系列对应春分/夏至/秋分/冬至），并在配置文件的 `sources` 记录核对来源。未配置年份只匹配固定日期，不复用上一年农历日期。
- **同日优先级**：`priorities` 数值越高越优先，未填写默认 10；`disabled` 用于暂停使用。
- **暗色图形约定**：每款包含白天和颠倒世界两张 SVG（`public/holiday-logos/`），暗色图本身已包含字形翻转，展示时不能再整体旋转图片。
- **文案区分**：`src/lib/holiday-logos.ts` 中 `description` 写节日本身的习俗或意义，`theme` 写对应 Logo 款式名。
- **新增实验入口**：同步登记到 `src/lib/experiments.ts`（命令面板与 Sitemap 共用）。
