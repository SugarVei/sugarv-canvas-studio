import { agentGalleryHtml } from "./library";
import type { CanvasItem, Device } from "./model";

export type ItemSourceResult = {
  code: string;
  language: string;
  editable: boolean;
};

const widgetSourceCache = new Map<string, Promise<string>>();

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function basicItemHtml(item: CanvasItem, device: Device): string {
  const frame = item.frames[device];
  const fontSize =
    device === "mobile"
      ? (item.mobileFontSize ?? item.fontSize)
      : item.fontSize;
  const styles = [
    `width: ${frame.w}px`,
    `height: ${frame.h}px`,
    item.color ? `color: ${item.color}` : "",
    fontSize ? `font-size: ${fontSize}px` : "",
    item.fontWeight ? `font-weight: ${item.fontWeight}` : "",
    item.fontFamily ? `font-family: ${item.fontFamily}` : "",
    item.align ? `text-align: ${item.align}` : "",
  ]
    .filter(Boolean)
    .join("; ");

  const text = escapeText(item.text ?? "");
  if (item.kind === "heading") {
    return `<h1 style="${styles}">${text}</h1>`;
  }
  if (item.kind === "text") {
    return `<p style="${styles}">${text}</p>`;
  }
  if (item.kind === "button") {
    return `<button type="button" style="${styles}">${text || "按钮"}</button>`;
  }
  if (item.kind === "input") {
    return `<input type="text" placeholder="${escapeAttr(item.text ?? "")}" style="${styles}" />`;
  }
  if (item.kind === "image") {
    const src = item.src
      ? item.src.startsWith("data:")
        ? `${item.src.slice(0, 64)}...`
        : item.src
      : "";
    return `<img src="${escapeAttr(src)}" alt="${escapeAttr(item.text ?? "")}" style="${styles}; object-fit: cover;" />`;
  }
  return "";
}

export function getSyncItemSource(
  item: CanvasItem,
  device: Device,
): ItemSourceResult | null {
  if (item.kind === "component") {
    return {
      code: item.component?.html ?? "",
      language: "HTML",
      editable: true,
    };
  }
  if (item.kind === "widget") {
    if (item.widgetId === "agent-loading-gallery") {
      return {
        code: agentGalleryHtml,
        language: "HTML",
        editable: false,
      };
    }
    return null;
  }
  return {
    code: basicItemHtml(item, device),
    language: "HTML",
    editable: false,
  };
}

export async function resolveItemSource(
  item: CanvasItem,
  device: Device,
): Promise<ItemSourceResult> {
  const sync = getSyncItemSource(item, device);
  if (sync) return sync;

  const widgetId = item.widgetId ?? "";
  if (!/^[A-Za-z0-9_-]+$/.test(widgetId)) {
    return {
      code: "// 未找到该组件的源码",
      language: "TSX",
      editable: false,
    };
  }

  let pending = widgetSourceCache.get(widgetId);
  if (!pending) {
    pending = (async () => {
      if (location.protocol === "file:") {
        throw new Error("本地离线打开模式下无法读取外部源码资源");
      }
      const response = await fetch(
        `${import.meta.env.BASE_URL}widget-sources/${widgetId}.json`,
      );
      if (!response.ok) {
        throw new Error("组件源码暂不可用");
      }
      const code = await response.json();
      if (typeof code !== "string" || !code.trim()) {
        throw new Error("组件源码为空");
      }
      return code;
    })();
    widgetSourceCache.set(widgetId, pending);
    pending.catch(() => widgetSourceCache.delete(widgetId));
  }

  return {
    code: await pending,
    language: "TSX / CSS",
    editable: false,
  };
}
