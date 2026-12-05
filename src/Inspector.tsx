import { useEffect, useLayoutEffect, useState } from "react";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowUp,
  ArrowDown,
  Copy,
  GripVertical,
  ImageUp,
  Minus,
  Monitor,
  Plus,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import {
  itemName,
  type CanvasItem,
  type Device,
  type FlowLink,
  type PageScreen,
  type Project,
  type Rect,
} from "./model";
import { RGBColorControl } from "./ColorPicker";
import { getWidgetButtonOptions } from "./buttonControls";
import type { FloatingCardBinding } from "./useFloatingCard";
import type { UiComponent } from "./componentFormat";

function ComponentEditor({ component, onApply }: {
  component: UiComponent; onApply: (component: UiComponent) => void;
}) {
  const [source, setSource] = useState(component.html);
  useEffect(() => setSource(component.html), [component.html]);
  return <section><details className="ui-source-editor">
    <summary>编辑组件 HTML</summary>
    <textarea className="full-field text-editor" aria-label="此实例的 HTML 源码" spellCheck={false}
      value={source} onChange={e => setSource(e.target.value)}/>
    <button type="button" className="plain-action" disabled={!source.trim() || source === component.html}
      onClick={() => onApply({ ...component, html: source })}>应用到此实例</button>
  </details></section>;
}

const paperPresets = [
  "#fffefb",
  "#f5f2e9",
  "#dfeadb",
  "#dfe8f7",
  "#f3e0dc",
  "#1f1e1d",
];

const inkPresets = [
  "#1f1e1d",
  "#5c5951",
  "#c96442",
  "#5d8a66",
  "#385b8a",
  "#faf9f5",
];

const wirePresets = [
  "#c96442",
  "#5d8a66",
  "#3b6ea5",
  "#8b5e83",
  "#c48a3a",
  "#1d1d1f",
];

const canvasPresets = [
  "#f5f4f0",
  "#eceae3",
  "#eef1ec",
  "#edf0f5",
  "#f4eeea",
  "#262523",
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

function ResizeHandles({ card }: { card: FloatingCardBinding }) {
  if (card.isNarrow) return null;
  return (
    <>
      <div
        className="card-resize-handle card-resize-e"
        aria-hidden="true"
        onPointerDown={(e) => card.onResizePointerDown("e", e)}
      />
      <div
        className="card-resize-handle card-resize-w"
        aria-hidden="true"
        onPointerDown={(e) => card.onResizePointerDown("w", e)}
      />
      <div
        className="card-resize-handle card-resize-s"
        aria-hidden="true"
        onPointerDown={(e) => card.onResizePointerDown("s", e)}
      />
      <div
        className="card-resize-handle card-resize-sw"
        aria-hidden="true"
        onPointerDown={(e) => card.onResizePointerDown("sw", e)}
      />
      <div
        className="card-resize-handle card-resize-se"
        title="拖动调节属性卡片宽高"
        aria-label="调节属性卡片尺寸"
        onPointerDown={(e) => card.onResizePointerDown("se", e)}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
          <path d="M9 3.5 3.5 9M9 7 7 9" />
        </svg>
      </div>
    </>
  );
}

type Props = {
  doc: Project;
  screen: PageScreen;
  device: Device;
  item: CanvasItem | undefined;
  selectedLink: FlowLink | undefined;
  open: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onClose: () => void;
  onProject: (patch: Partial<Project>) => void;
  onScreen: (patch: Partial<PageScreen>) => void;
  onDuplicateScreen: () => void;
  onDeleteScreen: () => void;
  onItem: (patch: Partial<CanvasItem>) => void;
  onFrame: (r: Rect) => void;
  onCopy: () => void;
  onDelete: () => void;
  onMove: (n: number) => void;
  onImage: (slot?: number) => void;
  onSetTarget: (toPageId: string, fromControl?: string) => void;
  onCreateTarget: (fromControl?: string) => void;
  onEditTarget: (screenId: string) => void;
  onUpdateLink: (linkId: string, patch: Partial<FlowLink>) => void;
  onDeleteLink: (linkId: string) => void;
  card: FloatingCardBinding;
};

type TargetFieldsProps = Pick<
  Props, "doc" | "screen" | "onItem" | "onSetTarget" | "onCreateTarget" | "onEditTarget"
> & {
  item: CanvasItem;
};

function TargetFields({
  doc, screen, item, onItem, onSetTarget, onCreateTarget, onEditTarget,
}: TargetFieldsProps) {
  const [options, setOptions] = useState<ReturnType<typeof getWidgetButtonOptions>>([]);
  const [chosenKey, chooseKey] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (item.kind !== "widget") return;
    const root = document.querySelector<HTMLElement>(
      `.sv-screen-node[data-screen-id="${CSS.escape(screen.id)}"] .sv-page-object[data-item-id="${CSS.escape(item.id)}"]`,
    );
    if (!root) return;
    const refresh = () => {
      const next = getWidgetButtonOptions(root);
      setOptions((old) =>
        next.length === old.length &&
        next.every((opt, i) => opt.key === old[i].key && opt.label === old[i].label)
          ? old : next,
      );
    };
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(root, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ["aria-label", "class", "data-flow-control", "role", "title", "type", "value"],
    });
    return () => observer.disconnect();
  }, [screen.id, item.id, item.kind, item.widgetId]);

  const bindings = doc.links.filter((l) => l.fromPageId === screen.id && l.fromItemId === item.id);
  const controls = [...options];
  let unavailableCount = 0;
  for (const { fromControl } of bindings) {
    if (fromControl && !controls.some((opt) => opt.key === fromControl)) {
      controls.push({ key: fromControl, label: `当前未显示的按钮 ${++unavailableCount}` });
    }
  }
  const defaultKey = bindings.length ? bindings[0].fromControl ?? "" : controls[0]?.key ?? "";
  const control = chosenKey === "" || controls.some((opt) => opt.key === chosenKey)
    ? chosenKey ?? "" : defaultKey;
  const targetId = bindings.find((l) => l.fromControl === (control || undefined))?.toPageId ?? "";
  const wholeTargetId = bindings.find((l) => !l.fromControl)?.toPageId;
  const inheritedTarget = control && doc.screens.find((s) => s.id === wholeTargetId);

  return (
    <section className="target-fields">
      <h2>{item.kind === "button" ? "按钮" : "点击交互"}</h2>
      {item.kind === "button" && (
        <label>
          按钮文字
          <input
            className="full-field"
            value={item.text ?? ""}
            onChange={(e) => onItem({ text: e.target.value })}
          />
        </label>
      )}
      {controls.length > 0 && (
        <label>
          触发按钮
          <select className="full-field" value={control} onChange={(e) => chooseKey(e.target.value)}>
            {controls.map((opt) => (
              <option key={opt.key} value={opt.key}>{opt.label}</option>
            ))}
            <option value="">整个组件</option>
          </select>
        </label>
      )}
      <label>
        点击后打开
        <select
          className="full-field"
          value={targetId}
          onChange={(e) => {
            chooseKey(control);
            onSetTarget(e.target.value, control || undefined);
          }}
        >
          <option value="">{inheritedTarget ? `沿用整个组件（${inheritedTarget.name}）` : "不跳转"}</option>
          {doc.screens.filter((s) => s.id !== screen.id).map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </label>
      <div className="layer-actions">
        <button
          type="button"
          onClick={() => {
            chooseKey(control);
            onCreateTarget(control || undefined);
          }}
        >
          <Plus />
          新建页面并绑定
        </button>
        {targetId && (
          <button type="button" onClick={() => onEditTarget(targetId)}>编辑目标页</button>
        )}
      </div>
    </section>
  );
}

export function Inspector({
  doc,
  screen,
  device,
  item,
  selectedLink,
  open,
  collapsed,
  onToggleCollapse,
  onClose,
  onProject,
  onScreen,
  onDuplicateScreen,
  onDeleteScreen,
  onItem,
  onFrame,
  onCopy,
  onDelete,
  onMove,
  onImage,
  onSetTarget,
  onCreateTarget,
  onEditTarget,
  onUpdateLink,
  onDeleteLink,
  card,
}: Props) {
  const page = screen.pages[device];
  const frame = item?.frames[device];
  const index = screen.items.findIndex((i) => i.id === item?.id);
  const DeviceIcon = device === "desktop" ? Monitor : Smartphone;

  const pageSize = (key: "w" | "h", v: number) => {
    if (v !== page[key])
      onScreen({
        pages: { ...screen.pages, [device]: { ...page, [key]: v } },
      });
  };

  const fitFont =
    item &&
    (device === "mobile"
      ? (item.mobileFontSize ?? item.fontSize)
      : item.fontSize);

  const cardClasses = [
    "floating-card",
    "inspector",
    !open && "is-hidden",
    collapsed && !card.isNarrow && "is-collapsed",
    card.isDragging && "is-dragging",
    card.isResizing && "is-resizing",
    card.isSnapping && "is-snapping",
  ]
    .filter(Boolean)
    .join(" ");

  const headerTitle = selectedLink
    ? "跳转连线 · 属性"
    : item
      ? `${itemName(item)} · 属性`
      : `${screen.name} · 页面`;

  return (
    <aside
      ref={card.ref}
      className={cardClasses}
      style={card.style}
      aria-label="属性面板"
      aria-hidden={!open}
      onPointerDown={card.onCardPointerDown}
    >
      <div
        className="card-drag-header"
        title={card.isNarrow ? undefined : "按住拖动位置，拖动边缘或右下角可调节卡片大小"}
        onPointerDown={card.onHeaderPointerDown}
      >
        <div className="card-header-title">
          <GripVertical className="drag-grip" aria-hidden="true" />
          <span className="title-text">{headerTitle}</span>
        </div>
        <div className="card-header-actions">
          {!card.isNarrow && (
            <button
              type="button"
              className="card-action-btn"
              aria-label={collapsed ? "展开属性卡片" : "折叠属性卡片"}
              title={collapsed ? "展开" : "折叠"}
              onClick={onToggleCollapse}
            >
              {collapsed ? <Plus /> : <Minus />}
            </button>
          )}
          <button
            type="button"
            className="card-action-btn"
            aria-label="隐藏属性卡片"
            title="隐藏"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
      </div>

      {(!collapsed || card.isNarrow) && (
        <>
          <div className="inspector-scroll">
            {selectedLink ? (
              <>
                <section>
                  <h2>跳转连线标签</h2>
                  <input
                    className="full-field"
                    aria-label="连线标签"
                    placeholder="例如：点击进入详情页"
                    value={selectedLink.label ?? ""}
                    maxLength={40}
                    onChange={(e) =>
                      onUpdateLink(selectedLink.id, { label: e.target.value })
                    }
                  />
                </section>
                <section>
                  <h2>跳转目标页面</h2>
                  <select
                    className="full-field"
                    aria-label="跳转目标页面"
                    value={selectedLink.toPageId}
                    onChange={(e) =>
                      onUpdateLink(selectedLink.id, {
                        toPageId: e.target.value,
                      })
                    }
                  >
                    {doc.screens
                      .filter((s) => s.id !== selectedLink.fromPageId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </section>
                <section>
                  <h2>连线颜色（RGB 调色）</h2>
                  <RGBColorControl
                    label="连线"
                    value={selectedLink.color ?? "#c96442"}
                    presets={wirePresets}
                    defaultOpenRgb
                    onChange={(color) =>
                      onUpdateLink(selectedLink.id, { color })
                    }
                  />
                </section>
                <section>
                  <div className="layer-actions">
                    <button
                      type="button"
                      className="danger"
                      onClick={() => onDeleteLink(selectedLink.id)}
                    >
                      <Trash2 />
                      删除此连线
                    </button>
                  </div>
                </section>
              </>
            ) : !item || !frame ? (
              <>
                <section>
                  <h2>当前页面名称</h2>
                  <input
                    className="full-field"
                    aria-label="页面名称"
                    value={screen.name}
                    maxLength={60}
                    onChange={(e) => onScreen({ name: e.target.value })}
                    onBlur={() => {
                      if (!screen.name.trim()) onScreen({ name: "未命名页面" });
                    }}
                  />
                </section>
                <section>
                  <h2>项目名称</h2>
                  <input
                    className="full-field"
                    aria-label="项目名称"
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
                    <DeviceIcon size={14} />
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
                  <h2>画布纸色（RGB 自由调色）</h2>
                  <RGBColorControl
                    label="背景"
                    value={screen.background}
                    presets={paperPresets}
                    defaultOpenRgb
                    onChange={(background) => onScreen({ background })}
                  />
                </section>
                <section>
                  <h2>无限画板底色</h2>
                  <RGBColorControl
                    label="工作台底色"
                    value={doc.canvasBg ?? "#f5f4f0"}
                    presets={canvasPresets}
                    defaultOpenRgb={false}
                    onChange={(canvasBg) => onProject({ canvasBg })}
                  />
                </section>
                <section>
                  <h2>页面管理</h2>
                  <div className="layer-actions">
                    <button type="button" onClick={onDuplicateScreen}>
                      <Copy />
                      复制页面
                    </button>
                    <button
                      type="button"
                      className="danger"
                      disabled={doc.screens.length <= 1}
                      onClick={onDeleteScreen}
                    >
                      <Trash2 />
                      删除页面
                    </button>
                  </div>
                </section>
              </>
            ) : (
              <>
                <TargetFields
                  key={`${screen.id}:${item.id}`}
                  doc={doc}
                  screen={screen}
                  item={item}
                  onItem={onItem}
                  onSetTarget={onSetTarget}
                  onCreateTarget={onCreateTarget}
                  onEditTarget={onEditTarget}
                />
                {item.kind === "component" && item.component &&
                  <ComponentEditor key={item.id} component={item.component} onApply={component => onItem({ component })}/>}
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
                    <h2>{item.kind === "input" ? "占位文字" : "文字排版与 RGB 调色"}</h2>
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
                          type="button"
                          key={align}
                          aria-label={
                            {
                              left: "左对齐",
                              center: "居中对齐",
                              right: "右对齐",
                            }[align]
                          }
                          aria-pressed={(item.align ?? "left") === align}
                          onClick={() => onItem({ align })}
                        >
                          <El size={14} />
                        </button>
                      ))}
                    </div>
                    <RGBColorControl
                      label="文字"
                      value={item.color ?? "#1f1e1d"}
                      presets={inkPresets}
                      defaultOpenRgb
                      onChange={(color) => onItem({ color })}
                    />
                  </section>
                )}
                {item.kind === "image" && (
                  <section>
                    <h2>图片</h2>
                    <button
                      type="button"
                      className="plain-action"
                      onClick={() => onImage()}
                    >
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
                          type="button"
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
                      type="button"
                      onClick={() => onMove(1)}
                      disabled={index === screen.items.length - 1}
                    >
                      <ArrowUp />
                      上移
                    </button>
                    <button
                      type="button"
                      onClick={() => onMove(-1)}
                      disabled={index === 0}
                    >
                      <ArrowDown />
                      下移
                    </button>
                  </div>
                </section>
                <section>
                  <div className="layer-actions">
                    <button type="button" onClick={onCopy}>
                      <Copy />
                      复制
                    </button>
                    <button type="button" onClick={onDelete} className="danger">
                      <Trash2 />
                      删除
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
          <ResizeHandles card={card} />
        </>
      )}
    </aside>
  );
}
