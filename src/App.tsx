import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  Check,
  ChevronDown,
  CloudCheck,
  CloudOff,
  Code2,
  Eye,
  FilePlus2,
  LayoutTemplate,
  LoaderCircle,
  Monitor,
  PanelLeft,
  PanelRight,
  Pencil,
  Redo2,
  Save,
  Smartphone,
  Undo2,
  X,
} from "lucide-react";
import { Stage } from "./Stage";
import { Inspector } from "./Inspector";
import { Palette } from "./Palette";
import { exampleProject } from "./example";
import { downloadPage } from "./export";
import {
  createItem,
  createProject,
  newId,
  type CanvasItem,
  type Device,
  type ItemKind,
  type Rect,
} from "./model";
import { useProject } from "./useProject";
import "./app.css";

type Upload =
  | { type: "add"; device: Device; x?: number; y?: number }
  | { type: "replace"; id: string; slot?: number };
function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error());
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}
const titleOf = (s: string) => s.trim() || "未命名网页";

export function App() {
  const {
    doc,
    ready,
    status,
    loadError,
    change,
    undo,
    redo,
    save,
    canUndo,
    canRedo,
  } = useProject();
  const [device, setDevice] = useState<Device>(() =>
      window.matchMedia("(max-width: 680px)").matches ? "mobile" : "desktop",
    ),
    [selectedId, select] = useState<string | null>(null);
  const [preview, setPreview] = useState(false),
    [menu, setMenu] = useState(false),
    [drawer, setDrawer] = useState<"library" | "inspector" | null>(null);
  const [confirm, setConfirm] = useState<"blank" | "example" | null>(null),
    [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuBox = useRef<HTMLDivElement>(null),
    picker = useRef<HTMLInputElement>(null),
    upload = useRef<Upload | null>(null);
  const latest = useRef(doc);
  latest.current = doc;
  const selected = doc.items.find((x) => x.id === selectedId);
  useEffect(() => {
    if (selectedId && !selected) select(null);
  }, [selectedId, selected]);
  const message = useCallback((s: string) => {
    setNotice(s);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 3000);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (!menu) return;
    const fn = (e: PointerEvent) => {
      if (!menuBox.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", fn);
    return () => document.removeEventListener("pointerdown", fn);
  }, [menu]);
  const selectItem = (id: string | null) => select(id);
  const setFrame = (id: string, rect: Rect) =>
    change((d) => ({
      ...d,
      items: d.items.map((i) =>
        i.id === id ? { ...i, frames: { ...i.frames, [device]: rect } } : i,
      ),
    }));
  const patchItem = (patch: Partial<CanvasItem>) =>
    change((d) => ({
      ...d,
      items: d.items.map((i) => (i.id === selectedId ? { ...i, ...patch } : i)),
    }));
  const remove = () => {
    if (!selected) return;
    change((d) => ({
      ...d,
      items: d.items.filter((i) => i.id !== selected.id),
    }));
    select(null);
  };
  const duplicate = () => {
    if (!selected) return;
    const id = newId();
    const offset = (r: Rect) => ({ ...r, x: r.x + 16, y: r.y + 16 });
    change((d) => {
      const old = d.items.find((x) => x.id === selected.id);
      if (!old) return d;
      const items = [...d.items];
      items.splice(items.indexOf(old) + 1, 0, {
        ...old,
        id,
        frames: {
          desktop: offset(old.frames.desktop),
          mobile: offset(old.frames.mobile),
        },
      });
      return { ...d, items };
    });
    select(id);
  };
  const moveLayer = (n: number) =>
    change((d) => {
      const index = d.items.findIndex((i) => i.id === selectedId),
        to = index + n;
      if (index < 0 || to < 0 || to >= d.items.length) return d;
      const items = [...d.items];
      [items[index], items[to]] = [items[to], items[index]];
      return { ...d, items };
    });
  function askImage(action: Upload) {
    upload.current = action;
    if (picker.current) {
      picker.current.value = "";
      picker.current.click();
    }
  }
  function add(key: string, x?: number, y?: number) {
    if (key === "basic:image") {
      askImage({ type: "add", device, x, y });
      return;
    }
    const kind = key.startsWith("basic:")
      ? (key.slice(6) as ItemKind)
      : "widget";
    const i = createItem(kind, device, latest.current, {
      x,
      y,
      widgetId: kind === "widget" ? key : undefined,
    });
    change((d) => ({ ...d, items: [...d.items, i] }));
    select(i.id);
    setDrawer(null);
  }
  async function fileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0],
      action = upload.current;
    upload.current = null;
    if (!file || !action) return;
    try {
      if (!file.type.startsWith("image/")) throw Error();
      const src = await readImage(file);
      const bitmap = new Image();
      bitmap.src = src;
      await bitmap.decode();
      if (action.type === "add") {
        const i = createItem("image", action.device, latest.current, {
          src,
          x: action.x,
          y: action.y,
        });
        for (const d of ["desktop", "mobile"] as const) {
          const r = i.frames[d];
          const ratio = bitmap.naturalWidth / bitmap.naturalHeight;
          if (ratio > 0) {
            const h = Math.max(
              12,
              Math.min(latest.current.pages[d].h, r.w / ratio),
            );
            r.h = Math.round(h);
            r.w = Math.max(12, Math.round(h * ratio));
            r.w = Math.min(r.w, latest.current.pages[d].w);
          }
        }
        change((d) => ({ ...d, items: [...d.items, i] }));
        select(i.id);
        setDrawer(null);
      } else {
        change((d) => ({
          ...d,
          items: d.items.map((i) => {
            if (i.id !== action.id) return i;
            if (action.slot === undefined) return { ...i, src };
            const images = [...(i.images ?? [])];
            images[action.slot] = src;
            return { ...i, images };
          }),
        }));
      }
    } catch {
      message("无法读取这张图片，请选择浏览器支持的图片文件。");
    }
  }
  async function saveNow() {
    message(
      (await save())
        ? "草稿已保存在此浏览器"
        : "保存失败，请检查浏览器存储空间。",
    );
  }
  async function exportNow() {
    setExporting(true);
    try {
      await downloadPage({ ...doc, name: titleOf(doc.name) });
      message("已导出独立网页");
    } catch {
      message("导出失败，请重试。");
    } finally {
      setExporting(false);
    }
  }
  function switchPreview() {
    setPreview(!preview);
    setMenu(false);
    setDrawer(null);
  }
  function applyProject(kind: "blank" | "example") {
    change(() => (kind === "blank" ? createProject() : exampleProject()));
    select(null);
    setDevice(
      window.matchMedia("(max-width: 680px)").matches ? "mobile" : "desktop",
    );
    setDrawer(null);
    setConfirm(null);
    setMenu(false);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      const t = e.target as HTMLElement;
      const typing = !!t.closest(
        "input,textarea,select,[contenteditable=true]",
      );
      const mod = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (mod && k === "s") {
        e.preventDefault();
        void saveNow();
        return;
      }
      if (k === "escape") {
        setMenu(false);
        setDrawer(null);
        setConfirm(null);
        if (preview) setPreview(false);
        else if (!typing) select(null);
        return;
      }
      if (typing || preview || confirm) return;
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if (mod && k === "y") {
        e.preventDefault();
        redo();
      }
      if (mod && k === "d") {
        e.preventDefault();
        duplicate();
      }
      if (k === "delete" || k === "backspace") {
        if (selected) {
          e.preventDefault();
          remove();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  const saveText =
    status === "saved"
      ? "草稿已保存"
      : status === "saving"
        ? "正在保存"
        : "草稿未保存";
  const StatusIcon =
    status === "error"
      ? CloudOff
      : status === "saving"
        ? LoaderCircle
        : CloudCheck;
  return (
    <div className={"studio" + (preview ? " preview-mode" : "")}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            <i />
            <b />
          </span>
          <span>
            SugarV <em>Canvas</em>
          </span>
        </div>
        <span className="crumb-line" aria-hidden="true">
          /
        </span>
        <div className="doc-menu" ref={menuBox}>
          <button
            className="doc-name"
            onClick={() => setMenu(!menu)}
            aria-expanded={menu}
            title="项目菜单"
          >
            <span>{titleOf(doc.name)}</span>
            <ChevronDown size={14} />
          </button>
          {menu && (
            <div className="menu project-menu">
              <button
                onClick={() => {
                  setMenu(false);
                  setPreview(false);
                  select(null);
                  setDrawer("inspector");
                  setTimeout(() => {
                    const el = document.querySelector<HTMLInputElement>(
                      '[aria-label="页面名称"]',
                    );
                    el?.focus();
                    el?.select();
                  }, 50);
                }}
              >
                <Pencil />
                重命名
              </button>
              <button
                onClick={() => {
                  setMenu(false);
                  setConfirm("blank");
                }}
              >
                <FilePlus2 />
                新建空白画布
              </button>
              <button
                onClick={() => {
                  setMenu(false);
                  setConfirm("example");
                }}
              >
                <LayoutTemplate />
                打开摄影示例
              </button>
              <button
                onClick={() => {
                  setMenu(false);
                  void saveNow();
                }}
              >
                <Save />
                保存草稿
              </button>
            </div>
          )}
        </div>
        <div className="device-toggle" aria-label="布局视图">
          <button
            aria-label="桌面"
            className={device === "desktop" ? "current" : ""}
            onClick={() => setDevice("desktop")}
            aria-pressed={device === "desktop"}
          >
            <Monitor />
            <span>桌面</span>
          </button>
          <button
            aria-label="手机"
            className={device === "mobile" ? "current" : ""}
            onClick={() => setDevice("mobile")}
            aria-pressed={device === "mobile"}
          >
            <Smartphone />
            <span>手机</span>
          </button>
        </div>
        <div className="toolbar-right">
          {!preview && (
            <div className="history-tools">
              <button
                className="icon-btn"
                aria-label="撤销"
                title="撤销 (Ctrl+Z)"
                disabled={!canUndo}
                onClick={undo}
              >
                <Undo2 />
              </button>
              <button
                className="icon-btn"
                aria-label="重做"
                title="重做 (Ctrl+Shift+Z)"
                disabled={!canRedo}
                onClick={redo}
              >
                <Redo2 />
              </button>
            </div>
          )}
          <button
            className={"preview-btn" + (preview ? " is-preview" : "")}
            onClick={switchPreview}
          >
            {preview ? <X /> : <Eye />}
            <span>{preview ? "退出预览" : "预览"}</span>
          </button>
          <button
            className="export-btn"
            onClick={exportNow}
            disabled={exporting || !ready}
          >
            {exporting ? <LoaderCircle className="spin" /> : <Code2 />}
            <span>{exporting ? "正在导出" : "导出 HTML"}</span>
          </button>
        </div>
      </header>
      {ready ? (
        <main className="workspace">
          {!preview && (
            <>
              <div className="mobile-bar">
                <button
                  onClick={() =>
                    setDrawer(drawer === "library" ? null : "library")
                  }
                >
                  <PanelLeft />
                  组件与图层
                </button>
                <button
                  onClick={() =>
                    setDrawer(drawer === "inspector" ? null : "inspector")
                  }
                >
                  <PanelRight />
                  属性
                </button>
              </div>
              {drawer && (
                <button
                  className="drawer-shade"
                  aria-label="关闭面板"
                  onClick={() => setDrawer(null)}
                />
              )}
              <Palette
                doc={doc}
                selectedId={selectedId}
                onSelect={(id) => {
                  select(id);
                  setDrawer(null);
                }}
                onAdd={add}
                open={drawer === "library"}
                onClose={() => setDrawer(null)}
              />
            </>
          )}
          <Stage
            doc={doc}
            device={device}
            preview={preview}
            selectedId={selectedId}
            onSelect={selectItem}
            onFrame={setFrame}
            onDropItem={add}
          />
          {!preview && (
            <Inspector
              doc={doc}
              item={selected}
              device={device}
              open={drawer === "inspector"}
              onClose={() => setDrawer(null)}
              onProject={(patch) => change((d) => ({ ...d, ...patch }))}
              onItem={patchItem}
              onFrame={(r) => selected && setFrame(selected.id, r)}
              onCopy={duplicate}
              onDelete={remove}
              onMove={moveLayer}
              onImage={(slot) =>
                selected && askImage({ type: "replace", id: selected.id, slot })
              }
            />
          )}
        </main>
      ) : (
        <main className="opening">
          <LoaderCircle className="spin" />
          正在打开画布…
        </main>
      )}
      <footer className="statusbar">
        <span className="mode-status">
          <i />
          {preview ? "预览模式" : "编辑模式"}
        </span>
        <button
          className={"save-state" + (status === "error" ? " error" : "")}
          title="立即保存 (Ctrl+S)"
          onClick={saveNow}
        >
          <StatusIcon size={14} />
          {saveText}
        </button>
      </footer>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={fileSelected}
      />
      <div className="announcements" aria-live="polite">
        {notice && <div className="toast">{notice}</div>}
        {loadError && !notice && (
          <div className="toast">无法读取本地草稿，请检查浏览器存储权限。</div>
        )}
      </div>
      {confirm && (
        <div className="dialog-shade" onClick={() => setConfirm(null)}>
          <section
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="dialog-title">
              {confirm === "blank" ? "新建空白画布？" : "打开摄影示例？"}
            </h2>
            <p>当前草稿将被替换。你可以在本次编辑中撤销这一步。</p>
            <div>
              <button
                className="preview-btn"
                autoFocus
                onClick={() => setConfirm(null)}
              >
                取消
              </button>
              <button
                className="export-btn"
                onClick={() => applyProject(confirm)}
              >
                <Check />
                {confirm === "blank" ? "新建画布" : "打开示例"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
