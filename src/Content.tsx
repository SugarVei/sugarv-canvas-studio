import type { CSSProperties } from "react";
import type { CanvasItem, Device } from "./model";
import { Widget } from "./library";
import { ComponentFrame } from "./ComponentFrame";
import "./content.css";

type ContentProps = { item: CanvasItem; device?: Device; edit?: boolean; linked?: boolean };

const families = {
  sans: 'Inter, "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif',
  serif: 'Georgia, "Noto Serif SC", SimSun, serif',
  mono: 'Consolas, "SFMono-Regular", monospace',
};

export function Content({
  item,
  device = "desktop",
  edit = false,
  linked = false,
}: ContentProps) {
  if (item.kind === "component") {
    return item.component ? <ComponentFrame component={item.component} inactive={edit || linked} /> : null;
  }
  if (item.kind === "widget") {
    return <Widget id={item.widgetId ?? ""} edit={edit} images={item.images} />;
  }
  if (item.kind === "image") {
    return item.src ? (
      <img
        className="sv-page-image"
        src={item.src}
        alt={item.text ?? ""}
        draggable={false}
      />
    ) : null;
  }

  const style: CSSProperties = {
    color: item.color,
    fontSize:
      device === "mobile"
        ? (item.mobileFontSize ?? item.fontSize)
        : item.fontSize,
    fontWeight: item.fontWeight,
    fontFamily: families[item.fontFamily ?? "sans"],
    textAlign: item.align,
  };
  if (item.kind === "heading")
    return (
      <h1 className="sv-page-text sv-page-title" style={style}>
        {item.text}
      </h1>
    );
  if (item.kind === "text")
    return (
      <p className="sv-page-text" style={style}>
        {item.text}
      </p>
    );
  if (item.kind === "button")
    return (
      <button
        type="button"
        className="sv-page-button"
        style={style}
        tabIndex={edit ? -1 : undefined}
      >
        {item.text?.trim() || "按钮"}
      </button>
    );
  return (
    <input
      className="sv-page-input"
      style={style}
      type="text"
      placeholder={item.text}
      aria-label={item.text || "文本框"}
      readOnly={edit}
      tabIndex={edit ? -1 : undefined}
    />
  );
}
