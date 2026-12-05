export const agentLoadingStates = [
  { id: "thinking", label: "Thinking", zh: "思考", phase: 0.27 },
  { id: "planning", label: "Planning", zh: "规划", phase: 0.5 },
  { id: "searching", label: "Searching", zh: "搜索", phase: 1.1 },
  { id: "browsing", label: "Browsing", zh: "浏览", phase: 0 },
  { id: "price-checking", label: "Price checking", zh: "查价", phase: 0.32 },
  { id: "comparing", label: "Comparing", zh: "比较", phase: 0.02 },
  { id: "calculating", label: "Calculating", zh: "计算", phase: 0.65 },
  { id: "reading", label: "Reading", zh: "阅读", phase: 0 },
  { id: "writing", label: "Writing", zh: "写作", phase: 0 },
  { id: "booking", label: "Booking", zh: "预订", phase: 0.05 },
  { id: "on-hold", label: "On hold", zh: "保持通话", phase: 0.2 },
  { id: "sending", label: "Sending", zh: "发送", phase: 0 },
  { id: "waiting", label: "Waiting", zh: "等待", phase: 0.77 },
  { id: "listening", label: "Listening", zh: "聆听", phase: 0 },
  { id: "filling-a-form", label: "Filling a form", zh: "填写表单", phase: 0.83 },
  { id: "coding", label: "Coding", zh: "编程", phase: 0 },
  { id: "uploading", label: "Uploading", zh: "上传", phase: 0.93 },
  { id: "summarizing", label: "Summarizing", zh: "总结", phase: 0.3 },
  { id: "navigating", label: "Navigating", zh: "导航", phase: 1.33 },
  { id: "checking", label: "Checking", zh: "检查", phase: 0.63 },
] as const;

export type AgentLoadingState = (typeof agentLoadingStates)[number]["id"];
