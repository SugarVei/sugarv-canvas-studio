import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  Type,
  AlignLeft,
  TextCursorInput,
  Image as Picture,
  Search,
  SlidersHorizontal,
  Layers,
  Shapes,
  Plus,
  X,
  Component as ComponentIcon,
  Check,
} from "lucide-react";
import { agentGroup, widgets } from "./library";
import { widgetThumbnail } from "./thumbnails";
import { itemName, type Project } from "./model";

const basic = [
  { key: "heading", name: "标题", icon: Type },
  { key: "text", name: "正文", icon: AlignLeft },
  { key: "input", name: "文本框", icon: TextCursorInput },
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
function beginDrag(e: DragEvent, key: string) {
  e.dataTransfer.setData("application/x-sugarv-item", key);
  e.dataTransfer.effectAllowed = "copy";
}
type Props = {
  doc: Project;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: (key: string) => void;
  onClose: () => void;
  open: boolean;
};
export function Palette({
  doc,
  selectedId,
  onSelect,
  onAdd,
  onClose,
  open,
}: Props) {
  const [tab, setTab] = useState<"components" | "layers">("components");
  const [term, setTerm] = useState("");
  const [group, setGroup] = useState("全部");
  const [filter, setFilter] = useState(false);
  const filterBox = useRef<HTMLDivElement>(null);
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
  const query = term.trim().toLowerCase();
  const matching = sorted.filter(
    (w) =>
      (group === "全部" || w.group === group) &&
      (!query ||
        [w.label, w.name, w.group, w.id, w.description].some((s) =>
          s.toLowerCase().includes(query),
        )),
  );
  return (
    <aside
      className={"library-panel side-panel" + (open ? " drawer-open" : "")}
      aria-label="素材面板"
    >
      <div className="library-tabs" role="tablist" aria-label="素材面板">
        <button
          role="tab"
          aria-selected={tab === "components"}
          onClick={() => setTab("components")}
        >
          <Shapes />
          组件库
        </button>
        <button
          role="tab"
          aria-selected={tab === "layers"}
          onClick={() => setTab("layers")}
        >
          <Layers />
          图层
        </button>
        <button
          className="close-drawer icon-btn"
          aria-label="关闭组件面板"
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      {tab === "components" ? (
        <>
          <div className="shelf-controls">
            <div className="search-field">
              <Search size={15} />
              <input
                aria-label="搜索组件"
                placeholder="搜索组件…"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
              {term && (
                <button
                  className="clear-query"
                  aria-label="清除搜索"
                  onClick={() => setTerm("")}
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <div className="filter-container" ref={filterBox}>
              <button
                className={"filter-btn" + (group !== "全部" ? " active" : "")}
                aria-label="筛选交互类型"
                aria-expanded={filter}
                onClick={() => setFilter(!filter)}
              >
                <SlidersHorizontal size={16} />
              </button>
              {filter && (
                <div className="menu filter-menu">
                  {categories.map((g) => (
                    <button
                      key={g}
                      onClick={() => {
                        setGroup(g);
                        setFilter(false);
                      }}
                    >
                      {g === "全部" ? "全部类型" : g}
                      {group === g && <Check size={14} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="shelf-scroll">
            {!query && group === "全部" && (
              <section className="basic-section">
                <h2>基础元素</h2>
                <div className="basic-row">
                  {basic.map((b) => (
                    <button
                      className="basic-tile"
                      key={b.key}
                      onClick={() => onAdd("basic:" + b.key)}
                      draggable
                      onDragStart={(e) => beginDrag(e, "basic:" + b.key)}
                      aria-label={"添加" + b.name}
                    >
                      <b.icon size={20} />
                      <span>{b.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section className="widget-section">
              <div className="shelf-heading">
                <h2>
                  {group === "全部" ? "交互组件" : group === agentGroup ? group : group + "组件"}
                  <span className="count">{matching.length}</span>
                </h2>
                {!query && (group === "全部" || group === agentGroup) && (
                  <button type="button" onClick={() => setGroup(group === agentGroup ? "全部" : agentGroup)}>
                    {group === agentGroup ? "全部组件" : agentGroup}
                  </button>
                )}
              </div>
              <div className="widget-shelf">
                {matching.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className="widget-tile"
                    draggable
                    onDragStart={(e) => beginDrag(e, w.id)}
                    onClick={() => onAdd(w.id)}
                    data-add-widget={w.id}
                    aria-label={"添加" + w.label}
                    title={w.description + " 拖入画布或点击添加。"}
                  >
                    <span className={"thumb thumb-" + w.id}>
                      {widgetThumbnail(w.id) ? (
                        <img
                          src={widgetThumbnail(w.id)}
                          draggable={false}
                          alt=""
                        />
                      ) : (
                        <ComponentIcon size={25} />
                      )}
                      <span className="thumb-add">
                        <Plus size={12} />
                      </span>
                    </span>
                    <span className="tile-caption">{w.label}</span>
                  </button>
                ))}
              </div>
              {matching.length === 0 && (
                <div className="no-results">
                  <Search size={22} />
                  <p>没有匹配的组件</p>
                  <button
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
          <h2>
            页面图层<span className="count">{doc.items.length}</span>
          </h2>
          {[...doc.items].reverse().map((i) => (
            <button
              key={i.id}
              className={"layer-row" + (i.id === selectedId ? " selected" : "")}
              onClick={() => onSelect(i.id)}
            >
              <span>
                {i.kind === "image" ? (
                  <Picture />
                ) : i.kind === "widget" ? (
                  <ComponentIcon />
                ) : i.kind === "input" ? (
                  <TextCursorInput />
                ) : (
                  <Type />
                )}
              </span>
              <span>
                {(i.kind === "text" || i.kind === "heading") && i.text
                  ? i.text
                  : itemName(i)}
              </span>
            </button>
          ))}
          {!doc.items.length && (
            <p className="empty-layers">添加的元素会出现在这里。</p>
          )}
        </div>
      )}
    </aside>
  );
}
