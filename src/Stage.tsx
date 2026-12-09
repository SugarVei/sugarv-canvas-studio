import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  CSSProperties,
  DragEvent,
  KeyboardEvent,
  MutableRefObject,
  PointerEvent,
} from "react";
import {
  ArrowLeft,
  Code2,
  Monitor,
  MousePointer2,
  Plus,
  Smartphone,
} from "lucide-react";
import { Content } from "./Content";
import { ItemSourcePopover } from "./ItemSourcePopover";
import { itemNavigation } from "./buttonControls";
import { itemName } from "./model";
import type {
  CanvasDocument,
  CanvasItem,
  Device,
  FlowLink,
  PageScreen,
  Point,
  Rect,
} from "./model";
import "./stage.css";

export type StageControls = {
  stepZoom: (direction: number) => void;
  fitAll: () => void;
  focusScreen: (screenId: string) => void;
};

export type StageZoomInfo = {
  scale: number;
  canZoomOut: boolean;
  canZoomIn: boolean;
};

type StageProps = {
  doc: CanvasDocument;
  device: Device;
  preview: boolean;
  activeScreenId: string;
  selectedId: string | null;
  selectedLinkId: string | null;
  safeInsetLeft?: number;
  safeInsetRight?: number;
  controlsRef?: MutableRefObject<StageControls | null>;
  onZoomInfo?: (info: StageZoomInfo) => void;
  onSelectScreen: (screenId: string) => void;
  onSelectItem: (screenId: string, itemId: string | null) => void;
  onSelectLink: (linkId: string | null) => void;
  onFrame: (screenId: string, itemId: string, rect: Rect) => void;
  onMoveScreen: (screenId: string, pos: Point) => void;
  onDropItem: (screenId: string, key: string, x: number, y: number) => void;
  onCreateLink: (fromPageId: string, toPageId: string, fromItemId?: string) => void;
  onUpdateComponentHtml?: (screenId: string, itemId: string, html: string) => void;
  onPreviewNavigate?: (screenName: string) => void;
};

const grips = {
  nw: "左上",
  n: "顶部",
  ne: "右上",
  e: "右侧",
  se: "右下",
  s: "底部",
  sw: "左下",
  w: "左侧",
};
type Operation = keyof typeof grips | "move";
type ItemGesture = {
  screenId: string;
  itemId: string;
  pointer: number;
  origin: Point;
  frame: Rect;
  operation: Operation;
};
type ScreenDrag = {
  screenId: string;
  pointer: number;
  startClient: Point;
  origPos: Point;
};
type WireDraft = {
  pointer: number;
  fromPageId: string;
  fromItemId?: string;
  startWorld: Point;
  currWorld: Point;
  hoverPageId: string | null;
};

const mime = "application/x-sugarv-item";
const zoomLevels = [0.15, 0.25, 0.33, 0.45, 0.6, 0.75, 1, 1.25, 1.5, 2, 2.5];
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
const same = (a: Rect, b: Rect) =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
const atFrame = (r: Rect): CSSProperties => ({
  left: r.x,
  top: r.y,
  width: r.w,
  height: r.h,
});
const arrowDelta: Record<string, Point> = {
  ArrowRight: { x: 1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowDown: { x: 0, y: 1 },
  ArrowUp: { x: 0, y: -1 },
};

function changeFrame(
  frame: Rect,
  operation: Operation,
  dx: number,
  dy: number,
  page: { w: number; h: number },
): Rect {
  dx = Math.round(dx);
  dy = Math.round(dy);
  let { x, y, w, h } = frame;
  if (operation === "move") {
    return {
      ...frame,
      x: clamp(x + dx, 0, page.w - w),
      y: clamp(y + dy, 0, page.h - h),
    };
  }
  const right = x + w,
    bottom = y + h;
  if (operation.includes("w")) {
    x = clamp(x + dx, 0, right - Math.min(20, w));
    w = right - x;
  }
  if (operation.includes("e")) w = clamp(w + dx, Math.min(20, w), page.w - x);
  if (operation.includes("n")) {
    y = clamp(y + dy, 0, bottom - Math.min(20, h));
    h = bottom - y;
  }
  if (operation.includes("s")) h = clamp(h + dy, Math.min(20, h), page.h - y);
  return { x, y, w, h };
}

function cubicPath(p1: Point, p2: Point, dir: number) {
  const dx = Math.abs(p2.x - p1.x);
  const dy = Math.abs(p2.y - p1.y);
  const offset = Math.max(96, Math.min(360, dx * 0.45 + dy * 0.14));
  const c1x = p1.x + offset * dir;
  const c1y = p1.y;
  const c2x = p2.x - offset * dir;
  const c2y = p2.y;
  const d = `M ${p1.x} ${p1.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  // Exact cubic Bezier midpoint at t = 0.5
  const mid: Point = {
    x: 0.125 * p1.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p2.x,
    y: 0.125 * p1.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p2.y,
  };
  return { d, mid };
}

function resolveLinkGeometry(
  link: FlowLink,
  screens: PageScreen[],
  device: Device,
  screenPosMap: Map<string, Point>,
  itemProposal: { screenId: string; itemId: string; rect: Rect } | null,
) {
  const fromScreen = screens.find((s) => s.id === link.fromPageId);
  const toScreen = screens.find((s) => s.id === link.toPageId);
  if (!fromScreen || !toScreen) return null;

  const fromPos = screenPosMap.get(fromScreen.id) ?? fromScreen.pos;
  const toPos = screenPosMap.get(toScreen.id) ?? toScreen.pos;
  const fromSize = fromScreen.pages[device];
  const toSize = toScreen.pages[device];

  const fromCenterX = fromPos.x + fromSize.w / 2;
  const toCenterX = toPos.x + toSize.w / 2;
  const goingRight = toCenterX >= fromCenterX;

  let start: Point;
  const srcItem = link.fromItemId
    ? fromScreen.items.find((i) => i.id === link.fromItemId)
    : undefined;
  if (srcItem) {
    const r =
      itemProposal &&
      itemProposal.screenId === fromScreen.id &&
      itemProposal.itemId === srcItem.id
        ? itemProposal.rect
        : srcItem.frames[device];
    start = {
      x: fromPos.x + (goingRight ? r.x + r.w : r.x),
      y: fromPos.y + r.y + r.h / 2,
    };
  } else {
    start = {
      x: fromPos.x + (goingRight ? fromSize.w : 0),
      y: fromPos.y + fromSize.h * 0.45,
    };
  }

  // Offset return wires gently so bidirectional links never overlap identically
  const targetYRatio = goingRight ? 0.38 : 0.62;
  const end: Point = {
    x: toPos.x + (goingRight ? 0 : toSize.w),
    y: toPos.y + toSize.h * targetYRatio,
  };

  const { d, mid } = cubicPath(start, end, goingRight ? 1 : -1);
  return { start, end, d, mid, goingRight };
}

export function Stage({
  doc,
  device,
  preview,
  activeScreenId,
  selectedId,
  selectedLinkId,
  safeInsetLeft = 0,
  safeInsetRight = 0,
  controlsRef,
  onZoomInfo,
  onSelectScreen,
  onSelectItem,
  onSelectLink,
  onFrame,
  onMoveScreen,
  onDropItem,
  onCreateLink,
  onUpdateComponentHtml,
  onPreviewNavigate,
}: StageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [viewSize, setViewSize] = useState({ w: 1200, h: 800 });
  const [cam, setCam] = useState({ x: 340, y: 130, zoom: 0.5 });
  const [animatingCam, setAnimatingCam] = useState(false);
  const initializedRef = useRef(false);

  const [itemProposal, setItemProposal] = useState<{
    screenId: string;
    itemId: string;
    rect: Rect;
  } | null>(null);
  const [screenProposal, setScreenProposal] = useState<{
    screenId: string;
    pos: Point;
  } | null>(null);
  const [wireDraft, setWireDraft] = useState<WireDraft | null>(null);
  const [dropScreenId, setDropScreenId] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const [space, setSpace] = useState(false);
  const [sourcePopover, setSourcePopover] = useState<{
    screenId: string;
    itemId: string;
    anchorRect: DOMRect;
  } | null>(null);
  const sourceBtnRef = useRef<HTMLButtonElement | null>(null);
  const sourceCloseTimerRef = useRef<number | null>(null);

  const clearSourceCloseTimer = useCallback(() => {
    if (sourceCloseTimerRef.current !== null) {
      window.clearTimeout(sourceCloseTimerRef.current);
      sourceCloseTimerRef.current = null;
    }
  }, []);

  const scheduleCloseSourcePopover = useCallback(() => {
    clearSourceCloseTimer();
    sourceCloseTimerRef.current = window.setTimeout(() => {
      setSourcePopover(null);
    }, 180);
  }, [clearSourceCloseTimer]);

  const openSourcePopover = useCallback(
    (screenId: string, itemId: string, target: HTMLElement) => {
      clearSourceCloseTimer();
      setSourcePopover({
        screenId,
        itemId,
        anchorRect: target.getBoundingClientRect(),
      });
    },
    [clearSourceCloseTimer],
  );

  useEffect(() => () => clearSourceCloseTimer(), [clearSourceCloseTimer]);

  useEffect(() => {
    if (preview || !selectedId) {
      clearSourceCloseTimer();
      setSourcePopover(null);
    }
  }, [preview, selectedId, clearSourceCloseTimer]);

  useEffect(() => {
    if (!sourcePopover || !sourceBtnRef.current) return;
    const rect = sourceBtnRef.current.getBoundingClientRect();
    setSourcePopover((prev) => (prev ? { ...prev, anchorRect: rect } : prev));
  }, [cam, viewSize, selectedId]);

  // Preview navigation history
  const [previewScreenId, setPreviewScreenId] = useState(activeScreenId);
  const [previewHistory, setPreviewHistory] = useState<string[]>([]);

  const itemGestureRef = useRef<ItemGesture | null>(null);
  const screenDragRef = useRef<ScreenDrag | null>(null);
  const wireDraftRef = useRef<WireDraft | null>(null);
  const panRef = useRef<{
    pointer: number;
    startX: number;
    startY: number;
    origCamX: number;
    origCamY: number;
    moved: boolean;
    clearOnClick: boolean;
  } | null>(null);

  const camRef = useRef(cam);
  camRef.current = cam;

  // Keep preview screen synced when entering preview mode
  useEffect(() => {
    if (preview) {
      setPreviewScreenId(activeScreenId);
      setPreviewHistory([]);
    }
  }, [preview, activeScreenId]);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () =>
      setViewSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fitBounds = useCallback(
    (
      bounds: { minX: number; minY: number; maxX: number; maxY: number },
      animate = true,
      maxZoom = 1,
    ) => {
      const el = stageRef.current;
      const vw = el?.clientWidth || viewSize.w || 1200;
      const vh = el?.clientHeight || viewSize.h || 800;
      const padL = safeInsetLeft + 36;
      const padR = safeInsetRight + 36;
      const padT = 104;
      const padB = 96;
      const availW = Math.max(220, vw - padL - padR);
      const availH = Math.max(220, vh - padT - padB);
      const bw = Math.max(100, bounds.maxX - bounds.minX);
      const bh = Math.max(100, bounds.maxY - bounds.minY);
      const zoom = clamp(Math.min(availW / bw, availH / bh, maxZoom), 0.16, 1.2);
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      const centerScreenX = padL + availW / 2;
      const centerScreenY = padT + availH / 2;
      if (animate) {
        setAnimatingCam(true);
        window.setTimeout(() => setAnimatingCam(false), 360);
      }
      setCam({
        x: Math.round(centerScreenX - cx * zoom),
        y: Math.round(centerScreenY - cy * zoom),
        zoom,
      });
    },
    [safeInsetLeft, safeInsetRight, viewSize.h, viewSize.w],
  );

  const fitAll = useCallback(
    (animate = true) => {
      if (!doc.screens.length) return;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const s of doc.screens) {
        const sz = s.pages[device];
        minX = Math.min(minX, s.pos.x);
        minY = Math.min(minY, s.pos.y - 44);
        maxX = Math.max(maxX, s.pos.x + sz.w);
        maxY = Math.max(maxY, s.pos.y + sz.h);
      }
      fitBounds({ minX, minY, maxX, maxY }, animate, 0.92);
    },
    [device, doc.screens, fitBounds],
  );

  const focusScreen = useCallback(
    (screenId: string, animate = true) => {
      const s = doc.screens.find((sc) => sc.id === screenId) ?? doc.screens[0];
      if (!s) return;
      const sz = s.pages[device];
      fitBounds(
        {
          minX: s.pos.x,
          minY: s.pos.y - 40,
          maxX: s.pos.x + sz.w,
          maxY: s.pos.y + sz.h,
        },
        animate,
        0.95,
      );
    },
    [device, doc.screens, fitBounds],
  );

  // Initial camera fit once viewport is measured
  useLayoutEffect(() => {
    if (preview || initializedRef.current || !viewSize.w) return;
    initializedRef.current = true;
    fitAll(false);
  }, [fitAll, preview, viewSize.w]);

  // Refit smoothly when switching between desktop and mobile view
  const prevDeviceRef = useRef(device);
  useEffect(() => {
    if (prevDeviceRef.current !== device) {
      prevDeviceRef.current = device;
      if (!preview) fitAll(true);
    }
  }, [device, fitAll, preview]);

  // Report zoom readout to Bottom Dock
  useEffect(() => {
    onZoomInfo?.({
      scale: cam.zoom,
      canZoomOut: cam.zoom > zoomLevels[0] + 0.005,
      canZoomIn: cam.zoom < zoomLevels[zoomLevels.length - 1] - 0.005,
    });
  }, [cam.zoom, onZoomInfo]);

  // Expose controls to Bottom Dock & App
  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = {
      stepZoom(direction: number) {
        const el = stageRef.current;
        const cx = (el?.clientWidth || 1200) / 2;
        const cy = (el?.clientHeight || 800) / 2;
        setCam((prev) => {
          const nextZoom =
            direction > 0
              ? zoomLevels.find((z) => z > prev.zoom + 0.005)
              : [...zoomLevels].reverse().find((z) => z < prev.zoom - 0.005);
          if (!nextZoom) return prev;
          const worldX = (cx - prev.x) / prev.zoom;
          const worldY = (cy - prev.y) / prev.zoom;
          return {
            x: cx - worldX * nextZoom,
            y: cy - worldY * nextZoom,
            zoom: nextZoom,
          };
        });
      },
      fitAll: () => fitAll(true),
      focusScreen: (id: string) => focusScreen(id, true),
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef, fitAll, focusScreen]);

  // Infinite wheel pan + Ctrl/Cmd wheel zoom around cursor
  useEffect(() => {
    if (preview) return;
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Allow normal scrolling inside floating cards if event bubbled
      if ((e.target as HTMLElement)?.closest(".floating-card,.floating-dock"))
        return;
      e.preventDefault();
      const bounds = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const dy =
          e.deltaY *
          (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
        setCam((prev) => {
          const nextZoom = clamp(prev.zoom * Math.exp(-dy * 0.0055), 0.15, 2.5);
          const localX = e.clientX - bounds.left;
          const localY = e.clientY - bounds.top;
          const worldX = (localX - prev.x) / prev.zoom;
          const worldY = (localY - prev.y) / prev.zoom;
          return {
            x: localX - worldX * nextZoom,
            y: localY - worldY * nextZoom,
            zoom: nextZoom,
          };
        });
      } else {
        setCam((prev) => ({
          ...prev,
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [preview]);

  // Spacebar pan mode
  useEffect(() => {
    if (preview) return;
    const onDown = (e: globalThis.KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      if (
        (e.target as HTMLElement)?.closest(
          'input, textarea, select, [contenteditable="true"], button:not(.sv-item-hit)',
        )
      )
        return;
      e.preventDefault();
      setSpace(true);
    };
    const clear = () => setSpace(false);
    const onUp = (e: globalThis.KeyboardEvent) => {
      if (e.code === "Space") clear();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", clear);
    };
  }, [preview]);

  function clientToWorld(clientX: number, clientY: number): Point {
    const bounds = stageRef.current!.getBoundingClientRect();
    const c = camRef.current;
    return {
      x: (clientX - bounds.left - c.x) / c.zoom,
      y: (clientY - bounds.top - c.y) / c.zoom,
    };
  }

  // Global pointer handlers for item drag/resize, screen drag, wire drag, and canvas pan
  useEffect(() => {
    const onMove = (e: globalThis.PointerEvent) => {
      if (panRef.current && panRef.current.pointer === e.pointerId) {
        const p = panRef.current;
        const dx = e.clientX - p.startX;
        const dy = e.clientY - p.startY;
        if (!p.moved && Math.hypot(dx, dy) > 4) p.moved = true;
        setCam((prev) => ({
          ...prev,
          x: p.origCamX + dx,
          y: p.origCamY + dy,
        }));
        return;
      }

      if (screenDragRef.current && screenDragRef.current.pointer === e.pointerId) {
        const sd = screenDragRef.current;
        const z = camRef.current.zoom;
        const nextPos = {
          x: Math.round(sd.origPos.x + (e.clientX - sd.startClient.x) / z),
          y: Math.round(sd.origPos.y + (e.clientY - sd.startClient.y) / z),
        };
        setScreenProposal({ screenId: sd.screenId, pos: nextPos });
        return;
      }

      if (itemGestureRef.current && itemGestureRef.current.pointer === e.pointerId) {
        const g = itemGestureRef.current;
        const screen = doc.screens.find((s) => s.id === g.screenId);
        if (!screen) return;
        const wpt = clientToWorld(e.clientX, e.clientY);
        const localX = wpt.x - screen.pos.x;
        const localY = wpt.y - screen.pos.y;
        const rect = changeFrame(
          g.frame,
          g.operation,
          localX - g.origin.x,
          localY - g.origin.y,
          screen.pages[device],
        );
        setItemProposal({ screenId: g.screenId, itemId: g.itemId, rect });
        return;
      }

      if (wireDraftRef.current && wireDraftRef.current.pointer === e.pointerId) {
        const w = wireDraftRef.current;
        const curr = clientToWorld(e.clientX, e.clientY);
        let hoverPageId: string | null = null;
        for (const s of doc.screens) {
          if (s.id === w.fromPageId) continue;
          const sz = s.pages[device];
          if (
            curr.x >= s.pos.x - 28 &&
            curr.x <= s.pos.x + sz.w + 28 &&
            curr.y >= s.pos.y - 44 &&
            curr.y <= s.pos.y + sz.h + 28
          ) {
            hoverPageId = s.id;
            break;
          }
        }
        const nextDraft = { ...w, currWorld: curr, hoverPageId };
        wireDraftRef.current = nextDraft;
        setWireDraft(nextDraft);
      }
    };

    const onUp = (e: globalThis.PointerEvent) => {
      if (panRef.current && panRef.current.pointer === e.pointerId) {
        const p = panRef.current;
        panRef.current = null;
        setPanning(false);
        if (!p.moved && p.clearOnClick) {
          onSelectItem(activeScreenId, null);
          onSelectLink(null);
        }
        return;
      }

      if (screenDragRef.current && screenDragRef.current.pointer === e.pointerId) {
        const sd = screenDragRef.current;
        screenDragRef.current = null;
        const z = camRef.current.zoom;
        const finalPos = {
          x: Math.round(sd.origPos.x + (e.clientX - sd.startClient.x) / z),
          y: Math.round(sd.origPos.y + (e.clientY - sd.startClient.y) / z),
        };
        setScreenProposal(null);
        if (finalPos.x !== sd.origPos.x || finalPos.y !== sd.origPos.y) {
          onMoveScreen(sd.screenId, finalPos);
        }
        return;
      }

      if (itemGestureRef.current && itemGestureRef.current.pointer === e.pointerId) {
        const g = itemGestureRef.current;
        itemGestureRef.current = null;
        const screen = doc.screens.find((s) => s.id === g.screenId);
        setItemProposal(null);
        if (screen) {
          const wpt = clientToWorld(e.clientX, e.clientY);
          const localX = wpt.x - screen.pos.x;
          const localY = wpt.y - screen.pos.y;
          const rect = changeFrame(
            g.frame,
            g.operation,
            localX - g.origin.x,
            localY - g.origin.y,
            screen.pages[device],
          );
          if (!same(rect, g.frame)) onFrame(g.screenId, g.itemId, rect);
        }
        return;
      }

      if (wireDraftRef.current && wireDraftRef.current.pointer === e.pointerId) {
        const w = wireDraftRef.current;
        wireDraftRef.current = null;
        setWireDraft(null);
        if (w.hoverPageId && w.hoverPageId !== w.fromPageId) {
          onCreateLink(w.fromPageId, w.hoverPageId, w.fromItemId);
        }
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [
    activeScreenId,
    device,
    doc.screens,
    onCreateLink,
    onFrame,
    onMoveScreen,
    onSelectItem,
    onSelectLink,
  ]);

  function startCanvasPan(e: PointerEvent<HTMLDivElement>) {
    if (preview || !e.isPrimary) return;
    const isMiddle = e.button === 1;
    const isSpacePan = space && e.button === 0;
    const clickedBlank =
      e.button === 0 &&
      !(e.target as Element).closest(
        ".sv-screen-node,.sv-wire-pill,.sv-wire-hit",
      );
    if (!isMiddle && !isSpacePan && !clickedBlank) return;
    e.preventDefault();
    panRef.current = {
      pointer: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origCamX: camRef.current.x,
      origCamY: camRef.current.y,
      moved: false,
      clearOnClick: clickedBlank && !isSpacePan,
    };
    setPanning(true);
  }

  function startScreenDrag(e: PointerEvent<HTMLDivElement>, screen: PageScreen) {
    if (preview || e.button !== 0 || !e.isPrimary || space) return;
    e.preventDefault();
    e.stopPropagation();
    clearSourceCloseTimer();
    setSourcePopover(null);
    onSelectScreen(screen.id);
    onSelectItem(screen.id, null);
    onSelectLink(null);
    screenDragRef.current = {
      screenId: screen.id,
      pointer: e.pointerId,
      startClient: { x: e.clientX, y: e.clientY },
      origPos: screen.pos,
    };
  }

  function startItemGesture(
    e: PointerEvent<HTMLButtonElement>,
    screen: PageScreen,
    item: CanvasItem,
    operation: Operation,
  ) {
    if (preview || e.button !== 0 || !e.isPrimary || space) return;
    e.preventDefault();
    e.stopPropagation();
    clearSourceCloseTimer();
    setSourcePopover(null);
    if (operation === "move") e.currentTarget.focus({ preventScroll: true });
    onSelectScreen(screen.id);
    onSelectItem(screen.id, item.id);
    onSelectLink(null);
    const wpt = clientToWorld(e.clientX, e.clientY);
    itemGestureRef.current = {
      screenId: screen.id,
      itemId: item.id,
      pointer: e.pointerId,
      frame: item.frames[device],
      operation,
      origin: { x: wpt.x - screen.pos.x, y: wpt.y - screen.pos.y },
    };
  }

  function startWireDrag(
    e: PointerEvent<HTMLButtonElement>,
    fromPageId: string,
    startWorld: Point,
    fromItemId?: string,
  ) {
    if (preview || e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    e.stopPropagation();
    clearSourceCloseTimer();
    setSourcePopover(null);
    const draft: WireDraft = {
      pointer: e.pointerId,
      fromPageId,
      fromItemId,
      startWorld,
      currWorld: startWorld,
      hoverPageId: null,
    };
    wireDraftRef.current = draft;
    setWireDraft(draft);
  }

  function keyMove(
    e: KeyboardEvent<HTMLButtonElement>,
    screen: PageScreen,
    item: CanvasItem,
    operation: Operation,
  ) {
    const delta = arrowDelta[e.key];
    if (!delta || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 10 : 1;
    const frame = item.frames[device];
    const next = changeFrame(
      frame,
      operation,
      delta.x * step,
      delta.y * step,
      screen.pages[device],
    );
    if (!same(frame, next)) onFrame(screen.id, item.id, next);
  }

  function handleDrop(e: DragEvent, screen: PageScreen) {
    if (preview || !e.dataTransfer.types.includes(mime)) return;
    e.preventDefault();
    setDropScreenId(null);
    const key = e.dataTransfer.getData(mime);
    if (!key) return;
    const wpt = clientToWorld(e.clientX, e.clientY);
    onDropItem(
      screen.id,
      key,
      Math.round(wpt.x - screen.pos.x),
      Math.round(wpt.y - screen.pos.y),
    );
  }

  // --- PREVIEW MODE (Live Multi-Page Navigation) ---
  if (preview) {
    const screen =
      doc.screens.find((s) => s.id === previewScreenId) ?? doc.screens[0];
    const page = screen.pages[device];
    const previewScale = Math.min(1, Math.max(0.25, (viewSize.w - 40) / page.w));
    const outgoingLinks = doc.links.filter((l) => l.fromPageId === screen.id);

    const navigatePreview = (targetId: string) => {
      const target = doc.screens.find((s) => s.id === targetId);
      if (!target || target.id === screen.id) return;
      setPreviewHistory((h) => [...h.slice(-19), screen.id]);
      setPreviewScreenId(target.id);
      onPreviewNavigate?.(target.name);
    };

    const goBack = () => {
      if (!previewHistory.length) return;
      const prevId = previewHistory[previewHistory.length - 1];
      setPreviewHistory((h) => h.slice(0, -1));
      setPreviewScreenId(prevId);
    };

    return (
      <section
        ref={stageRef}
        className="sv-stage sv-stage-preview"
        aria-label="网页预览"
      >
        <div className="sv-preview-scroll">
          <div
            className="sv-preview-bounds"
            style={{
              width: page.w * previewScale,
              height: page.h * previewScale,
            }}
          >
            <div
              className="sv-artboard"
              data-device={device}
              data-edit="false"
              style={{
                width: page.w,
                height: page.h,
                transform: `scale(${previewScale})`,
                transformOrigin: "0 0",
                backgroundColor: screen.background,
              }}
            >
              {screen.items.map((item) => {
                const rect = item.frames[device];
                const { whole: link, events } = itemNavigation(
                  item,
                  outgoingLinks.filter((link) => link.fromItemId === item.id),
                  navigatePreview,
                );
                const targetScreen = link
                  ? doc.screens.find((s) => s.id === link.toPageId)
                  : undefined;
                return (
                  <div
                    key={item.id}
                    data-item-id={item.id}
                    data-kind={item.kind}
                    className={
                      "sv-page-object" + (link ? " sv-preview-linked" : "")
                    }
                    style={atFrame(rect)}
                    {...events}
                    title={
                      link && targetScreen
                        ? `点击跳转至「${targetScreen.name}」`
                        : undefined
                    }
                  >
                    <div className="sv-object-content">
                      <Content item={item} device={device} linked={Boolean(link)} />
                    </div>
                    {link && targetScreen && (
                      <span className="sv-preview-linked-badge">
                        → {targetScreen.name}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {doc.screens.length > 1 && (
          <nav className="sv-preview-switcher" aria-label="预览页面切换">
            {previewHistory.length > 0 && (
              <button type="button" onClick={goBack} title="返回上一页">
                <ArrowLeft size={13} />
                返回
              </button>
            )}
            {doc.screens.map((s) => (
              <button
                key={s.id}
                type="button"
                className={s.id === screen.id ? "active" : undefined}
                onClick={() => navigatePreview(s.id)}
              >
                {s.name}
              </button>
            ))}
          </nav>
        )}
      </section>
    );
  }

  // --- INFINITE MULTI-PAGE CANVAS MODE ---
  const screenPosMap = new Map<string, Point>();
  for (const s of doc.screens) {
    screenPosMap.set(
      s.id,
      screenProposal && screenProposal.screenId === s.id
        ? screenProposal.pos
        : s.pos,
    );
  }

  // Adaptive infinite grid spacing
  let gridStep = 18 * cam.zoom;
  while (gridStep < 12) gridStep *= 2;
  while (gridStep > 44) gridStep /= 2;

  const DeviceIcon = device === "desktop" ? Monitor : Smartphone;
  const invScale = 1 / Math.max(0.25, cam.zoom);
  const headerScale = clamp(0.85 / cam.zoom, 1, 2.35);
  const portScale = clamp(0.9 / cam.zoom, 1, 2.2);

  const computedWires = doc.links
    .map((link) => {
      const geom = resolveLinkGeometry(
        link,
        doc.screens,
        device,
        screenPosMap,
        itemProposal,
      );
      return geom ? { link, ...geom } : null;
    })
    .filter((w): w is NonNullable<typeof w> => Boolean(w));

  return (
    <section
      ref={stageRef}
      className={"sv-stage" + (wireDraft ? " is-wiring" : "")}
      aria-label="无限画布工作区"
      data-pan={panning ? "active" : space ? "ready" : undefined}
      style={{
        backgroundColor: doc.canvasBg ?? "#f5f4f0",
        backgroundSize: `${gridStep}px ${gridStep}px`,
        backgroundPosition: `${cam.x}px ${cam.y}px`,
      }}
      onPointerDownCapture={startCanvasPan}
    >
      <div className="sv-stage-viewport">
        <div
          className={"sv-world" + (animatingCam ? " is-animating" : "")}
          style={{
            transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.zoom})`,
          }}
        >
          {/* Multi-Page Artboard Nodes */}
          {doc.screens.map((screen) => {
            const pos = screenPosMap.get(screen.id) ?? screen.pos;
            const page = screen.pages[device];
            const isActive = screen.id === activeScreenId;
            const isWireTarget = wireDraft?.hoverPageId === screen.id;
            const selectedItem =
              isActive && selectedId
                ? screen.items.find((i) => i.id === selectedId)
                : undefined;
            const selectedRect =
              selectedItem &&
              (itemProposal?.screenId === screen.id &&
              itemProposal.itemId === selectedItem.id
                ? itemProposal.rect
                : selectedItem.frames[device]);

            return (
              <div
                key={screen.id}
                className={
                  "sv-screen-node" +
                  (isActive ? " is-active" : "") +
                  (isWireTarget ? " is-wire-target" : "")
                }
                data-screen-id={screen.id}
                style={{
                  transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
                  width: page.w,
                }}
              >
                {/* Draggable Page Header Bar */}
                <div
                  className="sv-screen-header"
                  style={{ transform: `scale(${headerScale})` }}
                  title="拖动移动页面画板位置，双击居中聚焦"
                  onPointerDown={(e) => startScreenDrag(e, screen)}
                  onDoubleClick={() => focusScreen(screen.id, true)}
                >
                  <span className="sv-screen-title-group">
                    <span className="sv-screen-active-dot" aria-hidden="true" />
                    <DeviceIcon size={14} strokeWidth={1.7} />
                    <span>{screen.name}</span>
                  </span>
                  <span className="sv-screen-dims">
                    {page.w} × {page.h}
                  </span>
                </div>

                {/* Page Input & Output Flow Ports */}
                <div
                  className="sv-page-port sv-page-port-in"
                  style={{ transform: `translateY(-50%) scale(${portScale})` }}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  className="sv-page-port sv-page-port-out"
                  style={{ transform: `translateY(-50%) scale(${portScale})` }}
                  aria-label={`从「${screen.name}」拖出跳转连线`}
                  title="按住拖向其他页面，创建页面跳转连线"
                  onPointerDown={(e) =>
                    startWireDrag(e, screen.id, {
                      x: pos.x + page.w,
                      y: pos.y + page.h * 0.45,
                    })
                  }
                >
                  <Plus size={13} strokeWidth={2.4} />
                </button>

                <div
                  className={
                    "sv-page-extent" +
                    (dropScreenId === screen.id ? " sv-drag-over" : "")
                  }
                  style={{ width: page.w, height: page.h }}
                >
                  <div
                    className="sv-artboard"
                    data-testid="artboard"
                    data-device={device}
                    data-edit="true"
                    aria-label={screen.name}
                    style={
                      {
                        width: page.w,
                        height: page.h,
                        backgroundColor: screen.background,
                        "--sv-grip": 7 * invScale + "px",
                        "--sv-line": 1 * invScale + "px",
                        "--sv-hit": 17 * invScale + "px",
                      } as CSSProperties
                    }
                    onPointerDown={(e) => {
                      if (
                        e.button === 0 &&
                        !space &&
                        !(e.target as Element).closest(
                          "[data-item-id],.sv-size-grip,.sv-item-wire-port,.sv-item-source-port,.sv-item-side-actions",
                        )
                      ) {
                        onSelectScreen(screen.id);
                        onSelectItem(screen.id, null);
                        onSelectLink(null);
                      }
                    }}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes(mime)) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "copy";
                        setDropScreenId(screen.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (
                        !(e.relatedTarget instanceof Node) ||
                        !e.currentTarget.contains(e.relatedTarget)
                      )
                        setDropScreenId((cur) =>
                          cur === screen.id ? null : cur,
                        );
                    }}
                    onDrop={(e) => handleDrop(e, screen)}
                  >
                    {screen.items.map((item) => {
                      const rect =
                        itemProposal?.screenId === screen.id &&
                        itemProposal.itemId === item.id
                          ? itemProposal.rect
                          : item.frames[device];
                      return (
                        <div
                          key={item.id}
                          className="sv-page-object"
                          data-item-id={item.id}
                          data-kind={item.kind}
                          style={atFrame(rect)}
                        >
                          <div className="sv-object-content" inert>
                            <Content item={item} device={device} edit />
                          </div>
                          <button
                            className="sv-item-hit"
                            type="button"
                            aria-label={
                              "选择" +
                              (item.text?.slice(0, 26) || itemName(item))
                            }
                            onFocus={() => {
                              onSelectScreen(screen.id);
                              onSelectItem(screen.id, item.id);
                            }}
                            onKeyDown={(e) => keyMove(e, screen, item, "move")}
                            onPointerDown={(e) =>
                              startItemGesture(e, screen, item, "move")
                            }
                            onClick={() => {
                              onSelectScreen(screen.id);
                              onSelectItem(screen.id, item.id);
                              onSelectLink(null);
                            }}
                          />
                        </div>
                      );
                    })}

                    {selectedItem && selectedRect && (
                      <div
                        className="sv-selection"
                        style={atFrame(selectedRect)}
                      >
                        {(Object.keys(grips) as (keyof typeof grips)[]).map(
                          (grip) => (
                            <button
                              key={grip}
                              type="button"
                              className="sv-size-grip"
                              data-grip={grip}
                              aria-label={"调整" + grips[grip] + "尺寸"}
                              onPointerDown={(e) =>
                                startItemGesture(e, screen, selectedItem, grip)
                              }
                              onKeyDown={(e) =>
                                keyMove(e, screen, selectedItem, grip)
                              }
                            />
                          ),
                        )}
                        {/* Element-level Side Actions: Flow Port (+) & Source Preview (</>) */}
                        <div className="sv-item-side-actions">
                          <button
                            type="button"
                            className="sv-item-wire-port"
                            aria-label="从此元素拖出页面跳转连线"
                            title="按住拖向另一个页面，为该元素创建点击跳转连线"
                            onPointerDown={(e) =>
                              startWireDrag(
                                e,
                                screen.id,
                                {
                                  x: pos.x + selectedRect.x + selectedRect.w,
                                  y: pos.y + selectedRect.y + selectedRect.h / 2,
                                },
                                selectedItem.id,
                              )
                            }
                          >
                            <Plus
                              size={Math.round(11 * invScale)}
                              strokeWidth={2.5}
                            />
                          </button>
                          <button
                            ref={sourceBtnRef}
                            type="button"
                            className={
                              "sv-item-source-port" +
                              (sourcePopover?.itemId === selectedItem.id
                                ? " is-active"
                                : "")
                            }
                            aria-label="查看组件源码"
                            title="悬停查看源码"
                            onMouseEnter={(e) =>
                              openSourcePopover(
                                screen.id,
                                selectedItem.id,
                                e.currentTarget,
                              )
                            }
                            onMouseLeave={scheduleCloseSourcePopover}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              openSourcePopover(
                                screen.id,
                                selectedItem.id,
                                e.currentTarget,
                              );
                            }}
                          >
                            <Code2
                              size={Math.round(11 * invScale)}
                              strokeWidth={2.3}
                            />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {!screen.items.length && (
                    <div className="sv-empty-canvas">
                      <MousePointer2 size={24} strokeWidth={1.45} />
                      <span>将左侧组件或底部基础元素拖入此页面</span>
                    </div>
                  )}

                  {isWireTarget && (
                    <div className="sv-wire-target-banner">
                      <span>松开即可连接至「{screen.name}」</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Animated SVG Data-Flow Connection Wires */}
          <svg className="sv-wires-svg" aria-label="页面跳转连线层">
            <defs>
              {computedWires.map(({ link }) => {
                const col = link.color || "#c96442";
                return (
                  <marker
                    key={`m-${link.id}`}
                    id={`sv-arrow-${link.id}`}
                    viewBox="0 0 12 12"
                    refX="10"
                    refY="6"
                    markerWidth="9"
                    markerHeight="9"
                    orient="auto"
                  >
                    <path
                      d="M 1.5 2 L 10.5 6 L 1.5 10 z"
                      fill={col}
                    />
                  </marker>
                );
              })}
              <marker
                id="sv-arrow-draft"
                viewBox="0 0 12 12"
                refX="10"
                refY="6"
                markerWidth="9"
                markerHeight="9"
                orient="auto"
              >
                <path d="M 1.5 2 L 10.5 6 L 1.5 10 z" fill="#c96442" />
              </marker>
            </defs>

            {computedWires.map(({ link, start, d }) => {
              const col = link.color || "#c96442";
              const selected = link.id === selectedLinkId;
              const strokeW = selected ? 3.5 * invScale : 2.5 * invScale;
              return (
                <g
                  key={link.id}
                  className={
                    "sv-wire-group" + (selected ? " is-selected" : "")
                  }
                >
                  <path
                    className="sv-wire-hit"
                    d={d}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectLink(link.id);
                    }}
                  />
                  <path
                    className="sv-wire-base"
                    d={d}
                    stroke={col}
                    strokeWidth={strokeW}
                    markerEnd={`url(#sv-arrow-${link.id})`}
                  />
                  <path
                    className="sv-wire-pulse"
                    d={d}
                    stroke={col}
                    strokeWidth={strokeW}
                  />
                  <circle
                    cx={start.x}
                    cy={start.y}
                    r={5.5 * invScale}
                    fill="#fffefb"
                    stroke={col}
                    strokeWidth={2.2 * invScale}
                  />
                </g>
              );
            })}

            {wireDraft && (() => {
              const dir =
                wireDraft.currWorld.x >= wireDraft.startWorld.x ? 1 : -1;
              const { d } = cubicPath(
                wireDraft.startWorld,
                wireDraft.currWorld,
                dir,
              );
              return (
                <path
                  className="sv-wire-draft"
                  d={d}
                  style={{ strokeWidth: 3 * invScale }}
                  markerEnd="url(#sv-arrow-draft)"
                />
              );
            })()}
          </svg>

          {/* Interactive Midpoint Flow Labels */}
          {computedWires.map(({ link, mid }) => {
            const col = link.color || "#c96442";
            const selected = link.id === selectedLinkId;
            return (
              <button
                key={`pill-${link.id}`}
                type="button"
                className={"sv-wire-pill" + (selected ? " is-selected" : "")}
                style={{
                  left: mid.x,
                  top: mid.y,
                  transform: `translate(-50%, -50%) scale(${Math.min(1.6, Math.max(0.85, invScale * 0.72))})`,
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectLink(link.id);
                }}
              >
                <span
                  className="sv-wire-pill-dot"
                  style={{ backgroundColor: col }}
                />
                <span>{link.label || "点击跳转"}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!preview &&
        sourcePopover &&
        (() => {
          const popScreen = doc.screens.find(
            (s) => s.id === sourcePopover.screenId,
          );
          const popItem = popScreen?.items.find(
            (i) => i.id === sourcePopover.itemId,
          );
          if (!popScreen || !popItem) return null;
          return (
            <ItemSourcePopover
              item={popItem}
              device={device}
              anchorRect={sourcePopover.anchorRect}
              onMouseEnter={clearSourceCloseTimer}
              onMouseLeave={scheduleCloseSourcePopover}
              onClose={() => {
                clearSourceCloseTimer();
                setSourcePopover(null);
              }}
              onUpdateHtml={
                popItem.kind === "component" && onUpdateComponentHtml
                  ? (nextHtml) =>
                      onUpdateComponentHtml(popScreen.id, popItem.id, nextHtml)
                  : undefined
              }
            />
          );
        })()}
    </section>
  );
}

export default Stage;
