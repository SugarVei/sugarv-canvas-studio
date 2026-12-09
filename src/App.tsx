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
  Code2,
  Eye,
  FilePlus2,
  Layers,
  LayoutTemplate,
  LoaderCircle,
  Maximize,
  Minus,
  Monitor,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Shapes,
  SlidersHorizontal,
  Smartphone,
  Undo2,
  X,
} from "lucide-react";
import { Stage, type StageControls, type StageZoomInfo } from "./Stage";
import { Inspector } from "./Inspector";
import { Palette, basicElements, beginCanvasItemDrag } from "./Palette";
import { exampleProject } from "./example";
import { downloadPage } from "./export";
import {
  createItem,
  createProject,
  createScreen,
  newId,
  nextScreenPos,
  syncProjectCompat,
  type CanvasItem,
  type Device,
  type FlowLink,
  type ItemKind,
  type PageScreen,
  type Point,
  type Rect,
} from "./model";
import { useProject } from "./useProject";
import { useFloatingCards } from "./useFloatingCard";
import { resolveComponent, useComponentLibrary } from "./useComponentLibrary";
import { AccountDialog } from "./AccountDialog";
import { CanvasAvatar, CanvasAvatarPicker } from "./account/CanvasAvatar";
import { useAccountAvatar } from "./account/useAccountAvatar";
import type { UiComponent } from "./componentFormat";
import "./app.css";

type Upload =
  | { type: "add"; screenId: string; device: Device; x?: number; y?: number }
  | { type: "replace"; screenId: string; id: string; slot?: number };

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error());
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

const titleOf = (s: string) => s.trim() || "未命名网页";

export function App({ ownerId, accountLabel, legacyAccount = false, sessionIssue }: {
  ownerId: string;
  accountLabel: string;
  legacyAccount?: boolean;
  sessionIssue?: string;
}) {
  const {
    doc,
    ready,
    status,
    loadError,
    saveIssue,
    conflict,
    downloadDraftBackup,
    change,
    undo,
    redo,
    save,
    canUndo,
    canRedo,
  } = useProject(ownerId);

  const cards = useFloatingCards();

  const [device, setDevice] = useState<Device>(() =>
    window.matchMedia("(max-width: 680px)").matches ? "mobile" : "desktop",
  );
  const [activeScreenId, setActiveScreenId] = useState<string>("");
  const [selectedId, select] = useState<string | null>(null);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [menu, setMenu] = useState(false);
  const [accountOpen, setAccountOpen] = useState(legacyAccount);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const profile = useAccountAvatar(ownerId);
  const [confirm, setConfirm] = useState<"blank" | "example" | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");

  // Dual floating card states
  const [leftOpen, setLeftOpen] = useState(() => !cards.isNarrow);
  const [rightOpen, setRightOpen] = useState(() => !cards.isNarrow);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [leftTab, setLeftTab] = useState<"components" | "layers">("components");

  // Stage camera & zoom bridge
  const stageControlsRef = useRef<StageControls | null>(null);
  const [zoomInfo, setZoomInfo] = useState<StageZoomInfo>({
    scale: 0.5,
    canZoomOut: true,
    canZoomIn: true,
  });

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const upload = useRef<Upload | null>(null);
  const latest = useRef(doc);
  latest.current = doc;

  const activeScreen =
    doc.screens.find((s) => s.id === activeScreenId) ?? doc.screens[0];
  const currentScreenId = activeScreen.id;

  useEffect(() => {
    if (activeScreenId !== currentScreenId) {
      setActiveScreenId(currentScreenId);
    }
  }, [activeScreenId, currentScreenId]);

  const selected = activeScreen.items.find((x) => x.id === selectedId);
  const selectedLink = doc.links.find((l) => l.id === selectedLinkId);

  useEffect(() => {
    if (selectedId && !selected) select(null);
  }, [selectedId, selected]);

  useEffect(() => {
    if (selectedLinkId && !selectedLink) setSelectedLinkId(null);
  }, [selectedLinkId, selectedLink]);

  useEffect(() => {
    if (cards.isNarrow) {
      setLeftOpen(false);
      setRightOpen(false);
    }
  }, [cards.isNarrow]);

  const message = useCallback((s: string) => {
    setNotice(s);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 2800);
  }, []);
  const componentLibrary = useComponentLibrary(message, ownerId);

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

  const updateScreen = useCallback(
    (screenId: string, updater: (s: PageScreen) => PageScreen) => {
      change((d) =>
        syncProjectCompat({
          ...d,
          screens: d.screens.map((s) => (s.id === screenId ? updater(s) : s)),
        }),
      );
    },
    [change],
  );

  const handleSelectScreen = useCallback(
    (screenId: string, shouldFocus = false) => {
      setActiveScreenId(screenId);
      setSelectedLinkId(null);
      if (shouldFocus) {
        select(null);
        window.setTimeout(
          () => stageControlsRef.current?.focusScreen(screenId),
          20,
        );
      }
    },
    [],
  );

  const handleSelectItem = useCallback(
    (screenId: string, itemId: string | null) => {
      setActiveScreenId(screenId);
      select(itemId);
      if (itemId) setSelectedLinkId(null);
    },
    [],
  );

  const handleSelectLink = useCallback((linkId: string | null) => {
    setSelectedLinkId(linkId);
    if (linkId) {
      select(null);
      setRightOpen(true);
      setRightCollapsed(false);
    }
  }, []);

  const setFrame = useCallback(
    (screenId: string, id: string, rect: Rect) => {
      updateScreen(screenId, (s) => ({
        ...s,
        items: s.items.map((i) =>
          i.id === id ? { ...i, frames: { ...i.frames, [device]: rect } } : i,
        ),
      }));
    },
    [device, updateScreen],
  );

  const moveScreen = useCallback(
    (screenId: string, pos: Point) => {
      updateScreen(screenId, (s) => ({ ...s, pos }));
    },
    [updateScreen],
  );

  const patchItem = (patch: Partial<CanvasItem>) => {
    if (!selectedId) return;
    updateScreen(currentScreenId, (s) => ({
      ...s,
      items: s.items.map((i) => (i.id === selectedId ? { ...i, ...patch } : i)),
    }));
  };

  const remove = () => {
    if (!selected) return;
    const removedId = selected.id;
    change((d) =>
      syncProjectCompat({
        ...d,
        screens: d.screens.map((s) =>
          s.id === currentScreenId
            ? { ...s, items: s.items.filter((i) => i.id !== removedId) }
            : s,
        ),
        links: d.links.filter(
          (l) => l.fromPageId !== currentScreenId || l.fromItemId !== removedId,
        ),
      }),
    );
    select(null);
  };

  const duplicate = () => {
    if (!selected) return;
    const id = newId();
    const offset = (r: Rect) => ({ ...r, x: r.x + 16, y: r.y + 16 });
    updateScreen(currentScreenId, (s) => {
      const old = s.items.find((x) => x.id === selected.id);
      if (!old) return s;
      const items = [...s.items];
      items.splice(items.indexOf(old) + 1, 0, {
        ...old,
        id,
        frames: {
          desktop: offset(old.frames.desktop),
          mobile: offset(old.frames.mobile),
        },
      });
      return { ...s, items };
    });
    select(id);
  };

  const moveLayer = (n: number) =>
    updateScreen(currentScreenId, (s) => {
      const index = s.items.findIndex((i) => i.id === selectedId),
        to = index + n;
      if (index < 0 || to < 0 || to >= s.items.length) return s;
      const items = [...s.items];
      [items[index], items[to]] = [items[to], items[index]];
      return { ...s, items };
    });

  // Multi-page operations
  const makeNextScreen = () => {
    const screens = latest.current.screens;
    let number = screens.length + 1;
    while (screens.some((s) => s.name === `页面 ${number}`)) number++;
    return createScreen({
      name: `页面 ${number}`,
      pos: nextScreenPos(screens, device),
    });
  };

  const addScreen = () => {
    const newScreen = makeNextScreen();
    change((d) =>
      syncProjectCompat({
        ...d,
        screens: [...d.screens, newScreen],
      }),
    );
    setActiveScreenId(newScreen.id);
    select(null);
    setSelectedLinkId(null);
    message(`已新建「${newScreen.name}」，可拖动标题摆位并连线跳转`);
    window.setTimeout(() => stageControlsRef.current?.fitAll(), 50);
  };

  const duplicateScreen = () => {
    const pos = nextScreenPos(latest.current.screens, device);
    const cloned = createScreen({
      name: `${activeScreen.name} 副本`,
      background: activeScreen.background,
      pos,
      pages: {
        desktop: { ...activeScreen.pages.desktop },
        mobile: { ...activeScreen.pages.mobile },
      },
      items: activeScreen.items.map((item) => ({
        ...item,
        id: newId(),
        frames: {
          desktop: { ...item.frames.desktop },
          mobile: { ...item.frames.mobile },
        },
      })),
    });
    change((d) =>
      syncProjectCompat({
        ...d,
        screens: [...d.screens, cloned],
      }),
    );
    setActiveScreenId(cloned.id);
    select(null);
    message(`已复制「${cloned.name}」`);
    window.setTimeout(() => stageControlsRef.current?.fitAll(), 50);
  };

  const deleteScreen = () => {
    if (doc.screens.length <= 1) return;
    const removedId = activeScreen.id;
    const removedName = activeScreen.name;
    const remaining = doc.screens.filter((s) => s.id !== removedId);
    change((d) =>
      syncProjectCompat({
        ...d,
        screens: d.screens.filter((s) => s.id !== removedId),
        links: d.links.filter(
          (l) => l.fromPageId !== removedId && l.toPageId !== removedId,
        ),
      }),
    );
    setActiveScreenId(remaining[0].id);
    select(null);
    setSelectedLinkId(null);
    message(`已删除「${removedName}」`);
  };

  // Flow link operations
  const setFlowTarget = useCallback((
    fromPageId: string,
    fromItemId: string | undefined,
    fromControl: string | undefined,
    target: PageScreen | undefined,
    addTarget = false,
  ) => {
    // Page-to-page wires may branch. Each element or nested button has one target.
    const matches = (link: FlowLink) =>
      link.fromPageId === fromPageId && link.fromItemId === fromItemId &&
      link.fromControl === fromControl && (fromItemId !== undefined || link.toPageId === target?.id);
    const id = latest.current.links.find(matches)?.id ?? newId();
    change((d) => {
      const previous = d.links.find(matches);
      const links = d.links.filter((link) => !matches(link));
      if (!target && !previous) return d;
      if (target) {
        const oldName = d.screens.find((s) => s.id === previous?.toPageId)?.name;
        const defaultLabel = previous?.label === undefined || previous.label === `跳转至 ${oldName}`;
        links.push({
          id, fromPageId, fromItemId, fromControl, toPageId: target.id,
          label: defaultLabel ? `跳转至 ${target.name}` : previous.label,
          color: previous?.color ?? "#c96442",
        });
      }
      return syncProjectCompat({
        ...d, links, screens: addTarget && target ? [...d.screens, target] : d.screens,
      });
    });
    return id;
  }, [change]);

  const createFlowLink = useCallback(
    (fromPageId: string, toPageId: string, fromItemId?: string) => {
      if (fromPageId === toPageId) return;
      const toScreen = latest.current.screens.find((s) => s.id === toPageId);
      if (!toScreen) return;
      const id = setFlowTarget(fromPageId, fromItemId, undefined, toScreen);
      setSelectedLinkId(id);
      select(null);
      setRightOpen(true);
      setRightCollapsed(false);
      message(`已连接至「${toScreen.name}」，预览时点击即可跳转`);
    },
    [setFlowTarget, message],
  );

  const setItemTarget = (toPageId: string, fromControl?: string) => {
    if (!selected) return;
    const target = doc.screens.find((s) => s.id === toPageId);
    setFlowTarget(currentScreenId, selected.id, fromControl, target);
  };

  const createItemTarget = (fromControl?: string) => {
    if (!selected) return;
    const target = makeNextScreen();
    setFlowTarget(currentScreenId, selected.id, fromControl, target, true);
    message(`已新建并连接至「${target.name}」`);
  };

  const updateFlowLink = (linkId: string, patch: Partial<FlowLink>) => {
    change((d) => ({
      ...d,
      links: d.links.map((l) => (l.id === linkId ? { ...l, ...patch } : l)),
    }));
  };

  const deleteFlowLink = (linkId: string) => {
    change((d) => ({
      ...d,
      links: d.links.filter((l) => l.id !== linkId),
    }));
    if (selectedLinkId === linkId) setSelectedLinkId(null);
    message("已移除跳转连线");
  };

  function askImage(action: Upload) {
    upload.current = action;
    if (picker.current) {
      picker.current.value = "";
      picker.current.click();
    }
  }

  async function addToScreen(screenId: string, key: string, x?: number, y?: number) {
    if (key === "basic:image") {
      askImage({ type: "add", screenId, device, x, y });
      return;
    }
    let component: UiComponent | undefined;
    let kind: ItemKind = "widget";
    if (key.startsWith("ui:")) {
      const entry = componentLibrary.entries.get(key.slice(3));
      if (!entry) return;
      try {
        component = await resolveComponent(entry);
        kind = "component";
      } catch (error) {
        message(error instanceof Error ? error.message : "组件未能载入，请重试");
        return;
      }
    } else if (key.startsWith("basic:")) {
      const element = basicElements.find(element => "basic:" + element.key === key);
      if (!element) return;
      kind = element.key as ItemKind;
    }
    const targetScreen = latest.current.screens.find((s) => s.id === screenId);
    if (!targetScreen) return;
    const i = createItem(kind, device, targetScreen, {
      x,
      y,
      widgetId: kind === "widget" ? key : undefined,
      component,
    });
    updateScreen(targetScreen.id, (s) => ({ ...s, items: [...s.items, i] }));
    setActiveScreenId(targetScreen.id);
    select(i.id);
    setSelectedLinkId(null);
    if (cards.isNarrow) setLeftOpen(false);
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
        const targetScreen =
          latest.current.screens.find((s) => s.id === action.screenId) ??
          latest.current.screens[0];
        const i = createItem("image", action.device, targetScreen, {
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
              Math.min(targetScreen.pages[d].h, r.w / ratio),
            );
            r.h = Math.round(h);
            r.w = Math.max(12, Math.round(h * ratio));
            r.w = Math.min(r.w, targetScreen.pages[d].w);
          }
        }
        updateScreen(targetScreen.id, (s) => ({ ...s, items: [...s.items, i] }));
        setActiveScreenId(targetScreen.id);
        select(i.id);
        if (cards.isNarrow) setLeftOpen(false);
      } else {
        updateScreen(action.screenId, (s) => ({
          ...s,
          items: s.items.map((i) => {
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
    if (!ready) return;
    if (await save()) message("草稿已保存到账号");
  }

  async function exportNow() {
    setExporting(true);
    try {
      await downloadPage({ ...doc, name: titleOf(doc.name) });
      message("已导出多页面独立网页");
    } catch {
      message("导出失败，请重试。");
    } finally {
      setExporting(false);
    }
  }

  function switchPreview() {
    setPreview((p) => !p);
    setMenu(false);
  }

  function applyProject(kind: "blank" | "example") {
    const next = kind === "blank" ? createProject() : exampleProject();
    change(() => next);
    setActiveScreenId(next.screens[0].id);
    select(null);
    setSelectedLinkId(null);
    setDevice(
      window.matchMedia("(max-width: 680px)").matches ? "mobile" : "desktop",
    );
    setConfirm(null);
    setMenu(false);
    if (cards.isNarrow) {
      setLeftOpen(false);
      setRightOpen(false);
    }
    window.setTimeout(() => stageControlsRef.current?.fitAll(), 60);
  }

  function toggleLeftMode(target: "components" | "layers") {
    if (leftOpen && leftTab === target && !leftCollapsed) {
      setLeftOpen(false);
    } else {
      setLeftTab(target);
      setLeftOpen(true);
      setLeftCollapsed(false);
      if (cards.isNarrow) setRightOpen(false);
    }
  }

  function toggleRightCard() {
    if (rightOpen && !rightCollapsed) {
      setRightOpen(false);
    } else {
      setRightOpen(true);
      setRightCollapsed(false);
      if (cards.isNarrow) setLeftOpen(false);
    }
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || accountOpen) return;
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
        setConfirm(null);
        if (cards.isNarrow) {
          setLeftOpen(false);
          setRightOpen(false);
        }
        if (preview) setPreview(false);
        else if (!typing) {
          select(null);
          setSelectedLinkId(null);
        }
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
        if (selectedLinkId) {
          e.preventDefault();
          deleteFlowLink(selectedLinkId);
        } else if (selected) {
          e.preventDefault();
          remove();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  const saveText =
    !ready && !loadError
      ? "读取中"
      : { new: "新草稿", saved: "已保存", saving: "保存中", error: "未保存" }[status];

  const safeInsetLeft =
    !cards.isNarrow && leftOpen && !leftCollapsed ? cards.leftCard.width + 20 : 0;
  const safeInsetRight =
    !cards.isNarrow && rightOpen && !rightCollapsed ? cards.rightCard.width + 20 : 0;

  const narrowDrawerOpen = cards.isNarrow && (leftOpen || rightOpen);

  return (
    <div className={"studio" + (preview ? " preview-mode" : "")}>
      {/* Top 3 Detached Frosted-Glass Capsules */}
      <header className="topbar-floating">
        <div className="glass-capsule capsule-left">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.15"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
                <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
                <path d="M14 6.5h4.5a2 2 0 0 1 2 2V11" />
                <path d="M10 17.5H5.5a2 2 0 0 1-2-2V13" />
              </svg>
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
              type="button"
              className="doc-name"
              onClick={() => setMenu(!menu)}
              aria-expanded={menu}
              title="项目菜单"
            >
              <span>{titleOf(doc.name)}</span>
              <ChevronDown size={13.5} />
            </button>
            {menu && (
              <div className="menu project-menu">
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    setPreview(false);
                    select(null);
                    setSelectedLinkId(null);
                    setRightOpen(true);
                    setRightCollapsed(false);
                    if (cards.isNarrow) setLeftOpen(false);
                    setTimeout(() => {
                      const el = document.querySelector<HTMLInputElement>(
                        '[aria-label="项目名称"]',
                      );
                      el?.focus();
                      el?.select();
                    }, 60);
                  }}
                >
                  <Pencil />
                  重命名项目
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    addScreen();
                  }}
                >
                  <Plus />
                  添加新页面
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    setConfirm("blank");
                  }}
                >
                  <FilePlus2 />
                  新建空白画布
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    setConfirm("example");
                  }}
                >
                  <LayoutTemplate />
                  打开多页摄影示例
                </button>
                <button
                  type="button"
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
          <button
            type="button"
            className={
              "save-dot-btn" +
              (status === "error"
                ? " error"
                : status === "saving"
                  ? " saving"
                  : "")
            }
            title={`共 ${doc.screens.length} 页 · ${saveText} · 点击立即保存 (Ctrl+S)`}
            aria-label={`${saveText}，点击保存草稿`}
            disabled={!ready || conflict}
            onClick={saveNow}
          >
            {status === "saving" ? (
              <LoaderCircle size={12} className="spin" />
            ) : (
              <span className="save-dot" aria-hidden="true" />
            )}
            <span className="save-dot-label">
              {doc.screens.length}页 · {saveText}
            </span>
          </button>
        </div>

        <div className="glass-capsule capsule-center" aria-label="布局视图">
          <button
            type="button"
            aria-label="桌面"
            className={device === "desktop" ? "current" : ""}
            onClick={() => setDevice("desktop")}
            aria-pressed={device === "desktop"}
          >
            <Monitor />
            <span>桌面</span>
          </button>
          <button
            type="button"
            aria-label="手机"
            className={device === "mobile" ? "current" : ""}
            onClick={() => setDevice("mobile")}
            aria-pressed={device === "mobile"}
          >
            <Smartphone />
            <span>手机</span>
          </button>
        </div>

        <div className="glass-capsule capsule-right">
          <button
            type="button"
            className="account-entry"
            onClick={() => { setMenu(false); setAccountOpen(true); }}
            aria-label={`账户设置，${accountLabel}`}
            aria-haspopup="dialog"
            title={`账户设置 · ${accountLabel}`}
          >
            <CanvasAvatar avatar={profile.avatar} label={accountLabel} />
            <span className="account-name">{accountLabel}</span>
          </button>
          <button
            type="button"
            className={"preview-btn" + (preview ? " is-preview" : "")}
            aria-label={preview ? "退出预览" : "预览"}
            disabled={!ready}
            onClick={switchPreview}
          >
            {preview ? <X /> : <Eye />}
            <span>{preview ? "退出预览" : "预览"}</span>
          </button>
          <button
            type="button"
            className="export-btn"
            onClick={exportNow}
            disabled={exporting || !ready}
          >
            {exporting ? <LoaderCircle className="spin" /> : <Code2 />}
            <span>{exporting ? "正在导出" : "导出 HTML"}</span>
          </button>
        </div>
      </header>

      {/* Infinite Multi-Page Canvas Workspace + Resizable Draggable Dual Cards */}
      {ready ? (
        <main className="workspace">
          <Stage
            doc={doc}
            device={device}
            preview={preview}
            activeScreenId={currentScreenId}
            selectedId={selectedId}
            selectedLinkId={selectedLinkId}
            safeInsetLeft={safeInsetLeft}
            safeInsetRight={safeInsetRight}
            controlsRef={stageControlsRef}
            onZoomInfo={setZoomInfo}
            onSelectScreen={handleSelectScreen}
            onSelectItem={handleSelectItem}
            onSelectLink={handleSelectLink}
            onFrame={setFrame}
            onMoveScreen={moveScreen}
            onDropItem={addToScreen}
            onCreateLink={createFlowLink}
            onUpdateComponentHtml={(screenId, itemId, html) => {
              updateScreen(screenId, (s) => ({
                ...s,
                items: s.items.map((i) =>
                  i.id === itemId && i.kind === "component" && i.component
                    ? { ...i, component: { ...i.component, html } }
                    : i,
                ),
              }));
              message("已将修改后的源码同步至画布组件");
            }}
            onPreviewNavigate={(name) => message(`已跳转至「${name}」`)}
          />

          {!preview && (
            <>
              {narrowDrawerOpen && (
                <button
                  type="button"
                  className="drawer-shade"
                  aria-label="关闭面板"
                  onClick={() => {
                    setLeftOpen(false);
                    setRightOpen(false);
                  }}
                />
              )}

              <Palette
                componentLibrary={componentLibrary}
                doc={doc}
                activeScreen={activeScreen}
                selectedId={selectedId}
                tab={leftTab}
                onTabChange={setLeftTab}
                onSelectScreen={handleSelectScreen}
                onAddScreen={addScreen}
                onSelect={(id) => {
                  select(id);
                  setSelectedLinkId(null);
                  if (cards.isNarrow) setLeftOpen(false);
                }}
                onAdd={(key) => addToScreen(currentScreenId, key)}
                open={leftOpen}
                collapsed={leftCollapsed}
                onToggleCollapse={() => setLeftCollapsed((c) => !c)}
                onClose={() => setLeftOpen(false)}
                card={cards.leftCard}
              />

              <Inspector
                doc={doc}
                screen={activeScreen}
                item={selected}
                selectedLink={selectedLink}
                device={device}
                open={rightOpen}
                collapsed={rightCollapsed}
                onToggleCollapse={() => setRightCollapsed((c) => !c)}
                onClose={() => setRightOpen(false)}
                onProject={(patch) => change((d) => ({ ...d, ...patch }))}
                onScreen={(patch) =>
                  updateScreen(currentScreenId, (s) => ({ ...s, ...patch }))
                }
                onDuplicateScreen={duplicateScreen}
                onDeleteScreen={deleteScreen}
                onItem={patchItem}
                onFrame={(r) => selected && setFrame(currentScreenId, selected.id, r)}
                onCopy={duplicate}
                onDelete={remove}
                onMove={moveLayer}
                onImage={(slot) =>
                  selected &&
                  askImage({
                    type: "replace",
                    screenId: currentScreenId,
                    id: selected.id,
                    slot,
                  })
                }
                onSetTarget={setItemTarget}
                onCreateTarget={createItemTarget}
                onEditTarget={(id) => handleSelectScreen(id, true)}
                onUpdateLink={updateFlowLink}
                onDeleteLink={deleteFlowLink}
                card={cards.rightCard}
              />

              {/* Bottom Center macOS Floating Tool Dock */}
              <nav className="floating-dock" aria-label="快捷工具坞">
                <button
                  type="button"
                  className={
                    "dock-pill" +
                    (leftOpen && leftTab === "components"
                      ? " is-accent-active"
                      : "")
                  }
                  aria-pressed={leftOpen && leftTab === "components"}
                  onClick={() => toggleLeftMode("components")}
                >
                  <Shapes />
                  <span>组件库</span>
                </button>
                <button
                  type="button"
                  className={
                    "dock-pill" +
                    (leftOpen && leftTab === "layers" ? " is-ink-active" : "")
                  }
                  aria-pressed={leftOpen && leftTab === "layers"}
                  onClick={() => toggleLeftMode("layers")}
                >
                  <Layers />
                  <span>页面</span>
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  title="在无边画布上新增一个网页画板"
                  onClick={addScreen}
                >
                  <Plus />
                  <span>新页面</span>
                </button>

                <span className="dock-sep hide-mobile" aria-hidden="true" />

                <div
                  className="dock-basic-group"
                  aria-label="基础元素"
                >
                  {basicElements.map((b) => (
                    <button
                      type="button"
                      key={b.key}
                      className="dock-icon-btn basic-dock-btn"
                      title={`添加${b.name}（点击或拖入任意页面）`}
                      aria-label={"添加" + b.name}
                      draggable
                      onDragStart={(e) =>
                        beginCanvasItemDrag(e, "basic:" + b.key)
                      }
                      onClick={() => addToScreen(currentScreenId, "basic:" + b.key)}
                    >
                      <b.icon />
                    </button>
                  ))}
                </div>

                <span className="dock-sep" aria-hidden="true" />

                <button
                  type="button"
                  className={"dock-pill" + (rightOpen ? " is-ink-active" : "")}
                  aria-pressed={rightOpen}
                  onClick={toggleRightCard}
                >
                  <SlidersHorizontal />
                  <span>属性</span>
                </button>

                {cards.hasMoved && (
                  <button
                    type="button"
                    className="dock-pill is-reset"
                    title="复位左右悬浮卡片的默认位置与尺寸"
                    onClick={() => {
                      cards.resetPositions();
                      setLeftOpen(true);
                      setRightOpen(true);
                      setLeftCollapsed(false);
                      setRightCollapsed(false);
                      message("已复位双卡位置与尺寸");
                    }}
                  >
                    <RotateCcw />
                    <span>复位</span>
                  </button>
                )}

                <span className="dock-sep hide-mobile" aria-hidden="true" />

                <div className="dock-history-group">
                  <button
                    type="button"
                    className="dock-icon-btn"
                    aria-label="撤销"
                    title="撤销 (Ctrl+Z)"
                    disabled={!canUndo}
                    onClick={undo}
                  >
                    <Undo2 />
                  </button>
                  <button
                    type="button"
                    className="dock-icon-btn"
                    aria-label="重做"
                    title="重做 (Ctrl+Shift+Z)"
                    disabled={!canRedo}
                    onClick={redo}
                  >
                    <Redo2 />
                  </button>
                </div>

                <span className="dock-sep hide-mobile" aria-hidden="true" />

                <div className="dock-zoom" role="toolbar" aria-label="画布缩放">
                  <button
                    type="button"
                    onClick={() => stageControlsRef.current?.stepZoom(-1)}
                    aria-label="缩小画布"
                    title="缩小"
                    disabled={!zoomInfo.canZoomOut}
                  >
                    <Minus size={14} />
                  </button>
                  <output aria-label="缩放比例">
                    {Math.round(zoomInfo.scale * 100)}%
                  </output>
                  <button
                    type="button"
                    onClick={() => stageControlsRef.current?.stepZoom(1)}
                    aria-label="放大画布"
                    title="放大"
                    disabled={!zoomInfo.canZoomIn}
                  >
                    <Plus size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => stageControlsRef.current?.fitAll()}
                    aria-label="适应全部页面"
                    title="适应全部页面"
                  >
                    <Maximize size={13.5} />
                  </button>
                </div>
              </nav>
            </>
          )}
        </main>
      ) : (
        <main className="opening">
          {loadError ? (
            <button type="button" className="account-retry" onClick={() => window.location.reload()}>
              重新读取草稿
            </button>
          ) : <><LoaderCircle className="spin" />正在打开画布…</>}
        </main>
      )}

      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={fileSelected}
      />

      <div className="announcements" aria-live="polite">
        {notice && <div className="toast">{notice}</div>}
        {saveIssue && (
          <div className="toast account-save-error">
            <span>{saveIssue}</span>
            {ready && !conflict && <button type="button" onClick={saveNow}>重试保存</button>}
            {ready && <button type="button" onClick={downloadDraftBackup}>下载草稿备份</button>}
          </div>
        )}
      </div>

      {accountOpen && (
        <AccountDialog
          ownerId={ownerId}
          accountLabel={accountLabel}
          avatar={profile.avatar}
          onChangeAvatar={() => setAvatarPickerOpen(true)}
          avatarLoadFailed={profile.loadFailed}
          onReloadAvatar={profile.reload}
          legacyAccount={legacyAccount}
          sessionIssue={sessionIssue}
          pendingSave={ready && (status === "saving" || status === "error")}
          save={save}
          onBackup={downloadDraftBackup}
          onClose={() => setAccountOpen(false)}
        />
      )}

      {avatarPickerOpen && <CanvasAvatarPicker currentAvatar={profile.avatar}
        onSave={profile.save} onClose={() => setAvatarPickerOpen(false)} />}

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
              {confirm === "blank" ? "新建空白画布？" : "打开多页摄影示例？"}
            </h2>
            <p>当前草稿将被替换。你可以在本次编辑中撤销这一步。</p>
            <div>
              <button
                type="button"
                className="preview-btn"
                autoFocus
                onClick={() => setConfirm(null)}
              >
                取消
              </button>
              <button
                type="button"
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
