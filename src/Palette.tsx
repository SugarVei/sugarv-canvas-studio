import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  Type,
  AlignLeft,
  TextCursorInput,
  MousePointerClick,
  Image as Picture,
  Search,
  SlidersHorizontal,
  Layers,
  Shapes,
  Plus,
  Minus,
  X,
  GripVertical,
  Component as ComponentIcon,
  Check,
  Upload,
  Eye,
} from "lucide-react";
import { agentGroup, widgets } from "./library";
import { widgetThumbnail } from "./thumbnails";
import { itemName, type PageScreen, type Project } from "./model";
import type { FloatingCardBinding } from "./useFloatingCard";
import { ComponentPreview } from "./ComponentPreview";
import type { useComponentLibrary } from "./useComponentLibrary";
import type { LibraryEntry } from "./componentFormat";

export const basicElements = [
  { key: "heading", name: "标题", icon: Type },
  { key: "text", name: "正文", icon: AlignLeft },
  { key: "input", name: "文本框", icon: TextCursorInput },
  { key: "button", name: "按钮", icon: MousePointerClick },
  { key: "image", name: "图片", icon: Picture },
];

const priority = [
  "image-compare",
  "signature",
  "card-stack",
  "liq-toggle",
  "rolling-counter",
  "palette",
  "carousel",
  "wake-slider",
  "stacked-bars",
  "card-swap",
];

const sorted = [...widgets].sort(
  (a, b) =>
    (priority.includes(a.id) ? priority.indexOf(a.id) : 99) -
    (priority.includes(b.id) ? priority.indexOf(b.id) : 99),
);

const categories = ["全部", ...new Set(widgets.map((w) => w.group))];
const uiGroup = "ui:all";
const localGroup = "ui:local";
const categoryKey = (category: string) => "ui:category:" + category;

export function beginCanvasItemDrag(e: DragEvent, key: string) {
  e.dataTransfer.setData("application/x-sugarv-item", key);
  e.dataTransfer.effectAllowed = "copy";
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
        title="拖动调节卡片宽高"
        aria-label="调节卡片尺寸"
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
  activeScreen: PageScreen;
  selectedId: string | null;
  tab: "components" | "layers";
  onTabChange: (tab: "components" | "layers") => void;
  onSelectScreen: (screenId: string, focus?: boolean) => void;
  onAddScreen: () => void;
  onSelect: (id: string) => void;
  onAdd: (key: string) => void;
  open: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onClose: () => void;
  card: FloatingCardBinding;
  componentLibrary: ReturnType<typeof useComponentLibrary>;
};

export function Palette({
  doc,
  activeScreen,
  selectedId,
  tab,
  onTabChange,
  onSelectScreen,
  onAddScreen,
  onSelect,
  onAdd,
  open,
  collapsed,
  onToggleCollapse,
  onClose,
  card,
  componentLibrary,
}: Props) {
  const [term, setTerm] = useState("");
  const [group, setGroup] = useState("全部");
  const [filter, setFilter] = useState(false);
  const filterBox = useRef<HTMLDivElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<LibraryEntry | null>(null);
  const [limit, setLimit] = useState(30);
  useEffect(() => setLimit(30), [term, group]);

  useEffect(() => {
    if (!filter) return;
    const close = (e: PointerEvent) => {
      if (!filterBox.current?.contains(e.target as Node)) setFilter(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilter(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [filter]);

  const query = term.trim().toLowerCase().replace(/^#(?=\d)/, "");
  const entries = [...componentLibrary.entries.values()];
  const uiMatching = entries.filter(e =>
    (group === "全部" || group === uiGroup || group === categoryKey(e.category) ||
      (group === localGroup && componentLibrary.localIds.has(e.id))) &&
    (!query || [e.id, e.name, e.category, e.description ?? "", ...(e.keywords ?? [])]
      .some(text => text.toLowerCase().includes(query))));
  const groups = [
    ...categories.map(key => ({ key, label: key === "全部" ? "全部类型" : key })),
    ...(entries.length ? [{ key: uiGroup, label: "UI 组件" }] : []),
    ...(componentLibrary.localIds.size ? [{ key: localGroup, label: componentLibrary.accountScoped ? "账号导入" : "本机导入" }] : []),
    ...[...new Set(entries.map(e => e.category))].sort().map(label => ({ key: categoryKey(label), label })),
  ];
  const matching = sorted.filter(
    (w) =>
      (group === "全部" || w.group === group) &&
      (!query ||
        [w.label, w.name, w.group, w.id, w.description].some((s) =>
          s.toLowerCase().includes(query),
        )),
  );

  const agentCount = sorted.filter((w) => w.group === agentGroup).length;
  const cardClasses = [
    "floating-card",
    "library-panel",
    !open && "is-hidden",
    collapsed && !card.isNarrow && "is-collapsed",
    card.isDragging && "is-dragging",
    card.isResizing && "is-resizing",
    card.isSnapping && "is-snapping",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <aside
      ref={card.ref}
      className={cardClasses}
      style={card.style}
      aria-label="素材面板"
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
          <span className="title-text">
            {tab === "components" ? "交互组件" : "页面与图层"}
          </span>
          <span className="card-badge">
            {tab === "components" ? matching.length + uiMatching.length : doc.screens.length + "页"}
          </span>
        </div>
        <div className="card-header-actions">
          {!card.isNarrow && (
            <button
              type="button"
              className="card-action-btn"
              aria-label={collapsed ? "展开组件卡片" : "折叠组件卡片"}
              title={collapsed ? "展开" : "折叠"}
              onClick={onToggleCollapse}
            >
              {collapsed ? <Plus /> : <Minus />}
            </button>
          )}
          <button
            type="button"
            className="card-action-btn"
            aria-label="隐藏组件卡片"
            title="隐藏"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
      </div>

      {(!collapsed || card.isNarrow) && (
        <>
          <div className="library-segmented" role="tablist" aria-label="素材面板">
            <div className="library-segmented-track">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "components"}
                onClick={() => onTabChange("components")}
              >
                <Shapes />
                组件库
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "layers"}
                onClick={() => onTabChange("layers")}
              >
                <Layers />
                页面 / 图层
              </button>
            </div>
          </div>

          {tab === "components" ? (
            <>
              <div className="shelf-controls">
                <div className="search-field">
                  <Search size={14} />
                  <input
                    aria-label="搜索组件"
                    placeholder={`搜索 ${sorted.length + entries.length} 个组件…`}
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                  />
                  {term && (
                    <button
                      type="button"
                      className="clear-query"
                      aria-label="清除搜索"
                      onClick={() => setTerm("")}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <input ref={files} type="file" multiple hidden accept=".json,.html,.htm"
                  aria-label="选择 UI 组件文件" onChange={async e => {
                    const chosen = Array.from(e.currentTarget.files ?? []);
                    e.currentTarget.value = "";
                    if (chosen.length && await componentLibrary.importFiles(chosen)) {
                      setTerm(""); setGroup(localGroup); setLimit(30);
                    }
                  }}/>
                <button type="button" className="filter-btn import-ui-button"
                  title="导入独立 HTML 或 SugarV 组件包 JSON（可多选）" aria-label="导入 UI 组件"
                  disabled={componentLibrary.busy} onClick={() => files.current?.click()}>
                  <Upload size={14}/><span>{componentLibrary.busy ? "导入中" : "导入"}</span>
                </button>
                <div className="filter-container" ref={filterBox}>
                  <button
                    type="button"
                    className={"filter-btn" + (group !== "全部" ? " active" : "")}
                    aria-label="筛选交互类型"
                    aria-expanded={filter}
                    onClick={() => setFilter(!filter)}
                  >
                    <SlidersHorizontal size={15} />
                  </button>
                  {filter && (
                    <div className="menu filter-menu">
                      {groups.map((g) => (
                        <button
                          type="button"
                          key={g.key}
                          onClick={() => {
                            setGroup(g.key);
                            setFilter(false);
                          }}
                        >
                          {g.label}
                          {group === g.key && <Check size={14} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="quick-pills" aria-label="快捷分类">
                <button
                  type="button"
                  className={"quick-pill" + (group === "全部" ? " is-active" : "")}
                  onClick={() => setGroup("全部")}
                >
                  全部 {sorted.length + entries.length}
                </button>
                {entries.length > 0 && <button type="button"
                  className={"quick-pill" + (group === uiGroup ? " is-active" : "")}
                  onClick={() => setGroup(group === uiGroup ? "全部" : uiGroup)}>UI 组件 {entries.length}</button>}
                <button
                  type="button"
                  className={
                    "quick-pill" + (group === agentGroup ? " is-active" : "")
                  }
                  onClick={() =>
                    setGroup(group === agentGroup ? "全部" : agentGroup)
                  }
                >
                  Agent 动效 {agentCount}
                </button>
                {group !== "全部" && group !== agentGroup && group !== uiGroup && (
                  <button
                    type="button"
                    className="quick-pill is-active"
                    onClick={() => setGroup("全部")}
                  >
                    {groups.find(g => g.key === group)?.label} ×
                  </button>
                )}
              </div>

              <div className="shelf-scroll">
                {!query && group === "全部" && (
                  <section className="basic-section dock-duplicated">
                    <h2>基础元素</h2>
                    <div className="basic-row">
                      {basicElements.map((b) => (
                        <button
                          type="button"
                          className="basic-tile"
                          key={b.key}
                          onClick={() => onAdd("basic:" + b.key)}
                          draggable
                          onDragStart={(e) =>
                            beginCanvasItemDrag(e, "basic:" + b.key)
                          }
                          aria-label={"添加" + b.name}
                        >
                          <b.icon size={17} />
                          <span>{b.name}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                <section className="widget-section">
                  <div className="widget-shelf">
                    {matching.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        className="widget-tile"
                        draggable
                        onDragStart={(e) => beginCanvasItemDrag(e, w.id)}
                        onClick={() => onAdd(w.id)}
                        data-add-widget={w.id}
                        aria-label={"添加" + w.label}
                        title={w.description + " 拖入任意页面或点击添加到当前页。"}
                      >
                        <span className={"thumb thumb-" + w.id}>
                          {widgetThumbnail(w.id) ? (
                            <img
                              src={widgetThumbnail(w.id)}
                              draggable={false}
                              alt=""
                            />
                          ) : (
                            <ComponentIcon size={24} />
                          )}
                          <span className="thumb-add">
                            <Plus size={12} />
                          </span>
                        </span>
                        <span className="tile-caption">{w.label}</span>
                      </button>
                    ))}
                    {uiMatching.slice(0, limit).map(entry => {
                      const key = "ui:" + entry.id;
                      return <div className="ui-tile" key={key}>
                        <button type="button" className="widget-tile" draggable
                          onDragStart={e => beginCanvasItemDrag(e, key)} onClick={() => onAdd(key)}
                          data-add-widget={key} aria-label={"添加" + entry.name}
                          title={entry.name + " · " + entry.category + " · " + entry.id}>
                          <span className="thumb ui-thumb">
                            {entry.thumbnail ? <img loading="lazy" src={import.meta.env.BASE_URL + entry.thumbnail}
                              draggable={false} alt=""/> : <ComponentIcon size={24}/>}
                          </span>
                          <span className="tile-caption">{entry.name}</span>
                        </button>
                        <button type="button" className="ui-tile-preview"
                          aria-label={"预览" + entry.name} title="预览组件" onClick={() => setPreview(entry)}>
                          <Eye size={13}/>
                        </button>
                      </div>;
                    })}
                  </div>
                  {uiMatching.length > limit && <button type="button" className="ui-load-more"
                    onClick={() => setLimit(limit + 30)}>显示更多（{limit} / {uiMatching.length}）</button>}
                  {matching.length + uiMatching.length === 0 && (
                    <div className="no-results">
                      <Search size={20} />
                      <p>没有匹配的组件</p>
                      <button
                        type="button"
                        onClick={() => {
                          setTerm("");
                          setGroup("全部");
                        }}
                      >
                        清除筛选
                      </button>
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : (
            <div className="shelf-scroll layers-list">
              <div className="pages-mini-section">
                <h2>
                  <span>画板页面（{doc.screens.length}）</span>
                  <button
                    type="button"
                    className="mini-add-btn"
                    onClick={onAddScreen}
                  >
                    <Plus size={11} />
                    新建页面
                  </button>
                </h2>
                {doc.screens.map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    className={
                      "page-row" + (s.id === activeScreen.id ? " active" : "")
                    }
                    onClick={() => onSelectScreen(s.id, true)}
                  >
                    <span
                      className="page-swatch-dot"
                      style={{ backgroundColor: s.background }}
                    />
                    <span className="page-row-name">{s.name}</span>
                    <span className="page-row-count">{s.items.length}</span>
                  </button>
                ))}
              </div>

              <h2>
                <span>{activeScreen.name} · 图层</span>
                <span>{activeScreen.items.length}</span>
              </h2>
              {[...activeScreen.items].reverse().map((i) => (
                <button
                  type="button"
                  key={i.id}
                  className={
                    "layer-row" + (i.id === selectedId ? " selected" : "")
                  }
                  onClick={() => onSelect(i.id)}
                >
                  <span>
                    {i.kind === "image" ? (
                      <Picture />
                    ) : i.kind === "widget" || i.kind === "component" ? (
                      <ComponentIcon />
                    ) : i.kind === "input" ? (
                      <TextCursorInput />
                    ) : i.kind === "button" ? (
                      <MousePointerClick />
                    ) : (
                      <Type />
                    )}
                  </span>
                  <span>
                    {(i.kind === "text" || i.kind === "heading" || i.kind === "button") && i.text
                      ? i.text
                      : itemName(i)}
                  </span>
                </button>
              ))}
              {!activeScreen.items.length && (
                <p className="empty-layers">添加的元素会出现在这里。</p>
              )}
            </div>
          )}

          <ResizeHandles card={card} />
        </>
      )}
      {preview && <ComponentPreview key={preview.id} entry={preview} onClose={() => setPreview(null)}
        onAdd={() => { onAdd("ui:" + preview.id); setPreview(null); }}/>}
    </aside>
  );
}
