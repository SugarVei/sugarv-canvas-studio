import { useEffect, useState } from "react";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowUp,
  ArrowDown,
  Check,
  Copy,
  ImageUp,
  Layers,
  Monitor,
  Smartphone,
  SlidersHorizontal,
  Trash2,
  X,
  Component as ComponentIcon,
  File,
  Type,
  Image as Picture,
  TextCursorInput,
} from "lucide-react";
import {
  itemName,
  type CanvasItem,
  type Device,
  type Project,
  type Rect,
} from "./model";

const swatches = [
  "#ffffff",
  "#f5f2e9",
  "#dfeadb",
  "#dfe8f7",
  "#f3e0dc",
  "#242628",
];
function NumberField({
  label,
  value,
  unit,
  onChange,
  min = -9999,
  max = 9999,
}: {
  label: string;
  value: number;
  unit?: string;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  function commit() {
    const n = Number(draft);
    if (draft.trim() && Number.isFinite(n)) {
      const safe = Math.round(Math.max(min, Math.min(max, n)));
      onChange(safe);
      setDraft(String(safe));
    } else setDraft(String(value));
  }
  return (
    <label className="number-field">
      <span>{label}</span>
      <input
        aria-label={label}
        type="number"
        min={min}
        max={max}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      {unit && <small>{unit}</small>}
    </label>
  );
}
function ColorField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const hex = draft.trim().replace(/^#/, "");
    if (/^[a-f0-9]{6}$/i.test(hex)) onChange("#" + hex.toLowerCase());
    else if (/^[a-f0-9]{3}$/i.test(hex))
      onChange("#" + [...hex].map((c) => c + c).join(""));
    else setDraft(value);
  };
  return (
    <div className="color-field">
      <label className="color-square" style={{ backgroundColor: value }}>
        <input
          aria-label={label + "取色器"}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <input
        className="hex"
        aria-label={label + "色值"}
        value={draft.toUpperCase()}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={commit}
      />
    </div>
  );
}
type Props = {
  doc: Project;
  device: Device;
  item: CanvasItem | undefined;
  open: boolean;
  onClose: () => void;
  onProject: (patch: Partial<Project>) => void;
  onItem: (patch: Partial<CanvasItem>) => void;
  onFrame: (r: Rect) => void;
  onCopy: () => void;
  onDelete: () => void;
  onMove: (n: number) => void;
  onImage: (slot?: number) => void;
};
export function Inspector({
  doc,
  device,
  item,
  open,
  onClose,
  onProject,
  onItem,
  onFrame,
  onCopy,
  onDelete,
  onMove,
  onImage,
}: Props) {
  const page = doc.pages[device],
    frame = item?.frames[device],
    index = doc.items.findIndex((i) => i.id === item?.id);
  const DeviceIcon = device === "desktop" ? Monitor : Smartphone;
  const pageSize = (key: "w" | "h", v: number) => {
    if (v !== page[key])
      onProject({ pages: { ...doc.pages, [device]: { ...page, [key]: v } } });
  };
  const fitFont =
    item &&
    (device === "mobile"
      ? (item.mobileFontSize ?? item.fontSize)
      : item.fontSize);
  const Icon =
    item?.kind === "widget"
      ? ComponentIcon
      : item?.kind === "image"
        ? Picture
        : item?.kind === "input"
          ? TextCursorInput
          : item
            ? Type
            : File;
  return (
    <aside
      className={"inspector side-panel" + (open ? " drawer-open" : "")}
      aria-label="属性面板"
    >
      <div className="inspector-tab">
        <SlidersHorizontal size={16} />
        <strong>属性</strong>
        <button
          className="close-drawer icon-btn"
          aria-label="关闭属性面板"
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      <div className="inspector-scroll">
        <div className="inspected-object">
          <span className="object-icon">
            <Icon size={17} />
          </span>
          <span>{item ? itemName(item) : "页面画布"}</span>
        </div>
        {!item || !frame ? (
          <>
            <section>
              <h2>页面名称</h2>
              <input
                className="full-field"
                aria-label="页面名称"
                value={doc.name}
                maxLength={90}
                onChange={(e) => onProject({ name: e.target.value })}
                onBlur={() => {
                  if (!doc.name.trim()) onProject({ name: "未命名网页" });
                }}
              />
            </section>
            <section>
              <h2>画布尺寸</h2>
              <div className="device-line">
                <DeviceIcon size={15} />
                {device === "desktop" ? "桌面端" : "手机端"}
              </div>
              <div className="field-grid">
                <NumberField
                  label="宽"
                  value={page.w}
                  min={240}
                  max={4000}
                  onChange={(v) => pageSize("w", v)}
                />
                <NumberField
                  label="高"
                  value={page.h}
                  min={240}
                  max={12000}
                  onChange={(v) => pageSize("h", v)}
                />
              </div>
            </section>
            <section>
              <h2>背景颜色</h2>
              <ColorField
                label="背景"
                value={doc.background}
                onChange={(background) => onProject({ background })}
              />
              <div className="swatches">
                {swatches.map((color) => (
                  <button
                    key={color}
                    title={color}
                    aria-label={"背景设为 " + color}
                    style={{
                      backgroundColor: color,
                      color: color === "#242628" ? "white" : "#333",
                    }}
                    onClick={() => onProject({ background: color })}
                  >
                    {color.toLowerCase() === doc.background.toLowerCase() && (
                      <Check size={12} />
                    )}
                  </button>
                ))}
              </div>
            </section>
          </>
        ) : (
          <>
            <section>
              <h2>位置与尺寸</h2>
              <div className="field-grid">
                {(["x", "y", "w", "h"] as const).map((key, i) => (
                  <NumberField
                    key={key}
                    label={["X", "Y", "宽", "高"][i]}
                    value={frame[key]}
                    min={key === "w" || key === "h" ? 12 : -9999}
                    max={12000}
                    onChange={(v) => {
                      if (v !== frame[key]) onFrame({ ...frame, [key]: v });
                    }}
                  />
                ))}
              </div>
            </section>
            {(item.kind === "heading" ||
              item.kind === "text" ||
              item.kind === "input") && (
              <section>
                <h2>{item.kind === "input" ? "占位文字" : "文字内容"}</h2>
                <textarea
                  className="full-field text-editor"
                  aria-label="编辑文字内容"
                  value={item.text ?? ""}
                  onChange={(e) => onItem({ text: e.target.value })}
                />
                <div className="font-row">
                  <select
                    className="full-field"
                    aria-label="字体"
                    value={item.fontFamily ?? "sans"}
                    onChange={(e) =>
                      onItem({
                        fontFamily: e.target.value as CanvasItem["fontFamily"],
                      })
                    }
                  >
                    <option value="sans">无衬线</option>
                    <option value="serif">衬线</option>
                    <option value="mono">等宽</option>
                  </select>
                  <NumberField
                    label="字号"
                    value={fitFont ?? 16}
                    unit="px"
                    min={8}
                    max={240}
                    onChange={(v) =>
                      onItem(
                        device === "mobile"
                          ? { mobileFontSize: v }
                          : { fontSize: v },
                      )
                    }
                  />
                </div>
                <div className="alignment">
                  {(
                    [
                      ["left", AlignLeft],
                      ["center", AlignCenter],
                      ["right", AlignRight],
                    ] as const
                  ).map(([align, El]) => (
                    <button
                      key={align}
                      aria-label={
                        { left: "左对齐", center: "居中对齐", right: "右对齐" }[
                          align
                        ]
                      }
                      aria-pressed={(item.align ?? "left") === align}
                      onClick={() => onItem({ align })}
                    >
                      <El size={15} />
                    </button>
                  ))}
                </div>
                <ColorField
                  label="文字"
                  value={item.color ?? "#252525"}
                  onChange={(color) => onItem({ color })}
                />
              </section>
            )}
            {item.kind === "image" && (
              <section>
                <h2>图片</h2>
                <button className="plain-action" onClick={() => onImage()}>
                  <ImageUp />
                  替换图片
                </button>
              </section>
            )}
            {item.widgetId === "image-compare" && (
              <section>
                <h2>对比图片</h2>
                <div className="stack-actions">
                  {["左侧图片", "右侧图片"].map((v, i) => (
                    <button
                      key={v}
                      className="plain-action"
                      onClick={() => onImage(i)}
                    >
                      <ImageUp />
                      替换{v}
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section>
              <h2>图层顺序</h2>
              <div className="layer-actions">
                <button
                  onClick={() => onMove(1)}
                  disabled={index === doc.items.length - 1}
                >
                  <ArrowUp />
                  上移一层
                </button>
                <button onClick={() => onMove(-1)} disabled={index === 0}>
                  <ArrowDown />
                  下移一层
                </button>
              </div>
            </section>
            <section>
              <div className="layer-actions">
                <button onClick={onCopy}>
                  <Copy />
                  复制
                </button>
                <button onClick={onDelete} className="danger">
                  <Trash2 />
                  删除
                </button>
              </div>
            </section>
          </>
        )}
      </div>
      <div className="inspector-foot">
        <Layers size={14} />
        <span>{doc.items.length} 个元素</span>
      </div>
    </aside>
  );
}
