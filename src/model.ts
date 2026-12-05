import { widgets, widgetSize } from "./library";

export type Device = "desktop" | "mobile";
export type Size = { w: number; h: number };
export type Rect = Size & { x: number; y: number };
export type ItemKind = "widget" | "heading" | "text" | "input" | "image";
export type CanvasItem = {
  id: string;
  kind: ItemKind;
  widgetId?: string;
  text?: string;
  src?: string;
  images?: string[];
  color?: string;
  fontSize?: number;
  mobileFontSize?: number;
  fontWeight?: number;
  fontFamily?: "sans" | "serif" | "mono";
  align?: "left" | "center" | "right";
  frames: Record<Device, Rect>;
};

export type Project = {
  name: string;
  background: string;
  items: CanvasItem[];
  pages: Record<Device, Size>;
};

export type CanvasDocument = Project;

export function createProject(): Project {
  return {
    name: "未命名画布",
    background: "#ffffff",
    items: [],
    pages: { desktop: { w: 1200, h: 860 }, mobile: { w: 390, h: 844 } },
  };
}

export function newId(): string {
  return (
    crypto.randomUUID?.() ??
    `item-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

const defaults: Record<
  Exclude<ItemKind, "widget">,
  Size & { label: string; text: string }
> = {
  heading: { w: 390, h: 68, label: "标题", text: "在这里写下标题" },
  text: { w: 380, h: 90, label: "正文", text: "在这里写下正文。" },
  input: { w: 300, h: 54, label: "文本框", text: "请输入文字" },
  image: { w: 350, h: 240, label: "图片", text: "" },
};

type InsertOptions = {
  widgetId?: string;
  src?: string;
  text?: string;
  x?: number;
  y?: number;
};
export function createItem(
  kind: ItemKind,
  device: Device,
  project: Project,
  options: InsertOptions = {},
): CanvasItem {
  const makeFrame = (target: Device): Rect => {
    const size =
      kind === "widget" ? widgetSize(options.widgetId ?? "", target) : defaults[kind];
    const page = project.pages[target];
    const ratio = Math.min(
      1,
      Math.max(1, page.w - 32) / size.w,
      Math.max(1, page.h - 32) / size.h,
    );
    const w = Math.max(1, Math.round(size.w * ratio));
    const h = Math.max(1, Math.round(size.h * ratio));
    const offset = 24 + (project.items.length % 6) * 18;
    const x = (target === device ? options.x : undefined) ?? offset;
    const y = (target === device ? options.y : undefined) ?? offset;
    return {
      x: Math.round(Math.max(0, Math.min(x, page.w - w))),
      y: Math.round(Math.max(0, Math.min(y, page.h - h))),
      w,
      h,
    };
  };
  const item: CanvasItem = {
    id: newId(),
    kind,
    frames: { desktop: makeFrame("desktop"), mobile: makeFrame("mobile") },
  };
  if (kind === "widget") item.widgetId = options.widgetId;
  else if (kind === "image") item.src = options.src;
  else {
    item.text = options.text ?? defaults[kind].text;
    item.color = "#272822";
    item.fontSize = kind === "heading" ? 42 : 18;
    item.align = "left";
  }
  return item;
}

export function itemName(item: CanvasItem): string {
  if (item.kind === "widget")
    return (
      widgets.find((widget) => widget.id === item.widgetId)?.label ?? "组件"
    );
  return defaults[item.kind].label;
}
