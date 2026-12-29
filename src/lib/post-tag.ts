import type { Locale } from "./i18n";

const TAG_WHITESPACE_PATTERN = /\s+/gu;

const TAG_ALIASES = new Map<string, string>([["AI 编程", "AI编程"]]);

const TAG_EN_LABELS = new Map<string, string>([
  ["AI编程", "AI Coding"],
  ["AI 编码", "AI Coding"],
  ["工程实践", "Engineering"],
  ["代码审查", "Code Review"],
  ["大模型", "LLM"],
  ["软件工程", "Software Engineering"],
  ["上下文工程", "Context Engineering"],
  ["AI协作", "AI Collaboration"],
  ["系统设计", "System Design"],
  ["独立开发", "Indie Dev"],
  ["开源", "Open Source"],
  ["判断力", "Judgment"],
  ["生活", "Life"],
  ["安全", "Security"],
  ["多智能体", "Multi-Agent"],
  ["代码质量", "Code Quality"],
  ["工程师成长", "Career Growth"],
  ["学习", "Learning"],
  ["知识管理", "Knowledge Management"],
  ["测试", "Testing"],
  ["工程效率", "Engineering Productivity"],
  ["影视", "Film & TV"],
  ["性能优化", "Performance"],
  ["工作流", "Workflow"],
  ["AI工具", "AI Tools"],
  ["软件架构", "Software Architecture"],
  ["软件设计", "Software Design"],
  ["前端", "Frontend"],
  ["信息生态", "Information Ecosystem"],
  ["软件交付", "Software Delivery"],
  ["模型评测", "Model Eval"],
  ["信息安全", "InfoSec"],
  ["产品思考", "Product Thinking"],
  ["可观测性", "Observability"],
  ["AI架构", "AI Architecture"],
  ["提示词工程", "Prompt Engineering"],
  ["Prompt工程", "Prompt Engineering"],
  ["旅行", "Travel"],
  ["清迈", "Chiang Mai"],
  ["台湾", "Taiwan"],
  ["香港", "Hong Kong"],
  ["浏览器自动化", "Browser Automation"],
  ["代码重构", "Refactoring"],
  ["重构", "Refactoring"],
  ["编程", "Programming"],
  ["游戏", "Gaming"],
  ["认知负荷", "Cognitive Load"],
  ["生态", "Ecosystem"],
  ["工程师责任", "Engineering Responsibility"],
  ["元认知", "Metacognition"],
  ["推理引擎", "Inference Engines"],
  ["AI行业", "AI Industry"],
  ["硅谷", "Silicon Valley"],
  ["新闻", "News"],
  ["预测", "Forecasting"],
  ["需求管理", "Requirements"],
  ["形式化验证", "Formal Verification"],
  ["开发者成长", "Developer Growth"],
  ["开发者", "Developers"],
  ["AI基础", "AI Fundamentals"],
  ["哲学", "Philosophy"],
  ["科学", "Science"],
  ["策略组", "Strategy Team"],
  ["科学上网", "Networking"],
  ["工程节奏", "Engineering Rhythm"],
  ["前端工程", "Frontend Engineering"],
  ["产品设计", "Product Design"],
  ["创业", "Startups"],
  ["专注力", "Focus"],
  ["组织管理", "Org Management"],
  ["用户体验", "UX"],
  ["API 集成", "API Integration"],
  ["Agent协议", "Agent Protocols"],
  ["幂等性", "Idempotency"],
  ["运行时", "Runtime"],
  ["自动化运维", "AIOps"],
  ["产品管理", "Product Management"],
  ["青春", "Youth"],
  ["科研", "Research"],
  ["数据隔离", "Data Isolation"],
  ["软件测试", "Software Testing"],
  ["故障排查", "Troubleshooting"],
  ["模型蒸馏", "Model Distillation"],
  ["协作系统", "Collaboration Systems"],
  ["经验", "Experience"],
  ["技术选型", "Tech Selection"],
  ["原型设计", "Prototyping"],
  ["产品方法论", "Product Methodology"],
  ["社会", "Society"],
  ["警察", "Police"],
  ["保安", "Security Guard"],
  ["AI助手", "AI Assistants"],
  ["链路编排", "Orchestration"],
  ["服务", "Customer Service"],
  ["数据工程", "Data Engineering"],
  ["模型调度", "Model Routing"],
  ["工程师", "Engineers"],
  ["AI时代", "AI Era"],
  ["职业发展", "Career"],
  ["开发工具", "Dev Tools"],
  ["开发效率", "Dev Productivity"],
  ["知识蒸馏", "Knowledge Distillation"],
  ["技术概念", "Tech Concepts"],
  ["思考", "Reflections"],
  ["工程度量", "Engineering Metrics"],
  ["效率工具", "Productivity Tools"],
  ["商业化", "Monetization"],
  ["AI历史", "AI History"],
  ["工程文化", "Engineering Culture"],
  ["工程效能", "Engineering Effectiveness"],
  ["阅读", "Reading"],
  ["人工智能", "AI"],
  ["自我改进", "Self-Improvement"],
  ["AI安全", "AI Security"],
  ["付费服务", "Paid Services"],
  ["认知", "Cognition"],
  ["杜比视界", "Dolby Vision"],
  ["开发流程", "Dev Workflow"],
]);

export function canonicalTag(value: string): string {
  const normalized = value.normalize("NFKC").trim().replace(TAG_WHITESPACE_PATTERN, " ");
  return TAG_ALIASES.get(normalized) ?? normalized;
}

export function canonicalTags(values: string[]): string[] {
  return values.map(canonicalTag);
}

export function tagLabel(tag: string, locale: Locale = "zh"): string {
  const canonical = canonicalTag(tag);
  if (locale === "zh") {
    return canonical;
  }
  return TAG_EN_LABELS.get(canonical) ?? canonical;
}

export function localizeTags(tags: readonly string[], locale: Locale = "zh"): string[] {
  if (locale === "zh") {
    return tags.map(canonicalTag);
  }
  return [...new Set(tags.map((tag) => tagLabel(tag, "en")))];
}
