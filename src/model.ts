import { widgets, widgetSize } from "./library";
import type { UiComponent } from "./componentFormat";

export type Device = "desktop" | "mobile";
export type Size = { w: number; h: number };
export type Rect = Size & { x: number; y: number };
export type Point = { x: number; y: number };
export type ItemKind = "widget" | "component" | "heading" | "text" | "input" | "button" | "image";

export type CanvasItem = {
  id: string;
  kind: ItemKind;
  widgetId?: string;
  component?: UiComponent;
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

export type PageScreen = {
  id: string;
  name: string;
  background: string;
  pos: Point;
  pages: Record<Device, Size>;
  items: CanvasItem[];
};

export type FlowLink = {
  id: string;
  fromPageId: string;
  fromItemId?: string;
  fromControl?: string;
  toPageId: string;
  label?: string;
  color?: string;
};

export type Project = {
  name: string;
  canvasBg?: string;
  screens: PageScreen[];
  links: FlowLink[];
  // Mirrored fields from primary screen for backward compatibility
  background: string;
  items: CanvasItem[];
  pages: Record<Device, Size>;
};

export type CanvasDocument = Project;

export function newId(): string {
  return (
    crypto.randomUUID?.() ??
    `item-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

export function createScreen(
  options: {
    id?: string;
    name?: string;
    background?: string;
    pos?: Point;
    pages?: Record<Device, Size>;
    items?: CanvasItem[];
  } = {},
): PageScreen {
  return {
    id: options.id ?? newId(),
    name: options.name ?? "新页面",
    background: options.background ?? "#fffefb",
    pos: options.pos ?? { x: 0, y: 0 },
    pages: options.pages ?? {
      desktop: { w: 1100, h: 820 },
      mobile: { w: 390, h: 760 },
    },
    items: options.items ?? [],
  };
}

export function nextScreenPos(screens: PageScreen[], device: Device): Point {
  if (!screens.length) return { x: 0, y: 0 };
  let maxRight = -Infinity;
  let refY = screens[0].pos.y;
  for (const s of screens) {
    const right = s.pos.x + s.pages[device].w;
    if (right > maxRight) {
      maxRight = right;
      refY = s.pos.y;
    }
  }
  return { x: Math.round(maxRight + 220), y: Math.round(refY) };
}

export function syncProjectCompat(project: Project): Project {
  const first = project.screens[0];
  if (!first) return project;
  return {
    ...project,
    background: first.background,
    items: first.items,
    pages: first.pages,
  };
}

export function createProject(): Project {
  const home = createScreen({
    name: "首页",
    background: "#fffefb",
    pos: { x: 0, y: 0 },
    pages: { desktop: { w: 1100, h: 820 }, mobile: { w: 390, h: 760 } },
  });
  return syncProjectCompat({
    name: "未命名画布",
    canvasBg: "#f5f4f0",
    screens: [home],
    links: [],
    background: home.background,
    items: home.items,
    pages: home.pages,
  });
}

/** Migrate legacy v1 single-page drafts seamlessly into multi-page projects */
export function normalizeProject(raw: Partial<Project> & Record<string, unknown>): Project {
  if (Array.isArray(raw.screens) && raw.screens.length > 0) {
    const screens: PageScreen[] = raw.screens.map((s, idx) => ({
      id: typeof s.id === "string" && s.id ? s.id : newId(),
      name: typeof s.name === "string" && s.name.trim() ? s.name : `页面 ${idx + 1}`,
      background: typeof s.background === "string" ? s.background : "#fffefb",
      pos:
        s.pos && Number.isFinite(s.pos.x) && Number.isFinite(s.pos.y)
          ? { x: s.pos.x, y: s.pos.y }
          : { x: idx * 1320, y: 0 },
      pages: {
        desktop: {
          w: Number.isFinite(s.pages?.desktop?.w) ? s.pages.desktop.w : 1100,
          h: Number.isFinite(s.pages?.desktop?.h) ? s.pages.desktop.h : 820,
        },
        mobile: {
          w: Number.isFinite(s.pages?.mobile?.w) ? s.pages.mobile.w : 390,
          h: Number.isFinite(s.pages?.mobile?.h) ? s.pages.mobile.h : 760,
        },
      },
      items: Array.isArray(s.items) ? s.items : [],
    }));
    const validIds = new Set(screens.map((s) => s.id));
    const links: FlowLink[] = Array.isArray(raw.links)
      ? raw.links.filter(
          (l): l is FlowLink =>
            Boolean(l) &&
            typeof l.id === "string" &&
            validIds.has(l.fromPageId) &&
            validIds.has(l.toPageId) &&
            l.fromPageId !== l.toPageId,
        )
      : [];
    return syncProjectCompat({
      name: typeof raw.name === "string" ? raw.name : "未命名画布",
      canvasBg: typeof raw.canvasBg === "string" ? raw.canvasBg : "#f5f4f0",
      screens,
      links,
      background: screens[0].background,
      items: screens[0].items,
      pages: screens[0].pages,
    });
  }

  // Legacy single-page v1 draft
  const legacyScreen = createScreen({
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name : "首页",
    background: typeof raw.background === "string" ? raw.background : "#fffefb",
    pos: { x: 0, y: 0 },
    pages: {
      desktop: {
        w: Number.isFinite(raw.pages?.desktop?.w) ? raw.pages!.desktop.w : 1100,
        h: Number.isFinite(raw.pages?.desktop?.h) ? raw.pages!.desktop.h : 820,
      },
      mobile: {
        w: Number.isFinite(raw.pages?.mobile?.w) ? raw.pages!.mobile.w : 390,
        h: Number.isFinite(raw.pages?.mobile?.h) ? raw.pages!.mobile.h : 760,
      },
    },
    items: Array.isArray(raw.items) ? raw.items : [],
  });
  return syncProjectCompat({
    name: typeof raw.name === "string" ? raw.name : "未命名画布",
    canvasBg: "#f5f4f0",
    screens: [legacyScreen],
    links: [],
    background: legacyScreen.background,
    items: legacyScreen.items,
    pages: legacyScreen.pages,
  });
}

const defaults: Record<
  Exclude<ItemKind, "widget" | "component">,
  Size & { label: string; text: string }
> = {
  heading: { w: 390, h: 68, label: "标题", text: "在这里写下标题" },
  text: { w: 380, h: 90, label: "正文", text: "在这里写下正文。" },
  input: { w: 300, h: 54, label: "文本框", text: "请输入文字" },
  button: { w: 148, h: 46, label: "按钮", text: "按钮" },
  image: { w: 350, h: 240, label: "图片", text: "" },
};

type InsertOptions = {
  widgetId?: string;
  component?: UiComponent;
  src?: string;
  text?: string;
  x?: number;
  y?: number;
};

export function createItem(
  kind: ItemKind,
  device: Device,
  screen: Pick<PageScreen, "pages" | "items">,
  options: InsertOptions = {},
): CanvasItem {
  const makeFrame = (target: Device): Rect => {
    const size =
      kind === "widget"
        ? widgetSize(options.widgetId ?? "", target)
        : kind === "component"
          ? { w: options.component!.width, h: options.component!.height }
          : defaults[kind];
    const page = screen.pages[target];
    const ratio = Math.min(
      1,
      Math.max(1, page.w - 32) / size.w,
      Math.max(1, page.h - 32) / size.h,
    );
    const w = Math.max(1, Math.round(size.w * ratio));
    const h = Math.max(1, Math.round(size.h * ratio));
    const offset = 24 + (screen.items.length % 6) * 18;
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
  if (kind === "component") item.component = options.component;
  else if (kind === "widget") item.widgetId = options.widgetId;
  else if (kind === "image") item.src = options.src;
  else if (kind === "button") {
    item.text = options.text ?? defaults.button.text;
    item.color = "#ffffff";
    item.fontSize = 16;
    item.align = "center";
  } else {
    item.text = options.text ?? defaults[kind].text;
    item.color = "#1f1e1d";
    item.fontSize = kind === "heading" ? 42 : 18;
    item.align = "left";
  }
  return item;
}

export function itemName(item: CanvasItem): string {
  if (item.kind === "component") return item.component?.name ?? "UI 组件";
  if (item.kind === "widget")
    return (
      widgets.find((widget) => widget.id === item.widgetId)?.label ?? "组件"
    );
  return defaults[item.kind].label;
}
