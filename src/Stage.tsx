import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  DragEvent,
  KeyboardEvent,
  PointerEvent,
} from "react";
import {
  Maximize,
  Minus,
  Monitor,
  MousePointer2,
  Plus,
  Smartphone,
} from "lucide-react";
import { Content } from "./Content";
import { itemName } from "./model";
import type { CanvasDocument, CanvasItem, Device, Rect } from "./model";
import "./stage.css";

type StageProps = {
  doc: CanvasDocument;
  device: Device;
  preview: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onFrame: (id: string, rect: Rect) => void;
  onDropItem: (key: string, x: number, y: number) => void;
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
type Cursor = { x: number; y: number };
type Gesture = {
  id: string;
  pointer: number;
  origin: Cursor;
  frame: Rect;
  operation: Operation;
};

const mime = "application/x-sugarv-item";
const zoomLevels = [0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3];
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
const arrowDelta: Record<string, Cursor> = {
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

export function Stage({
  doc,
  device,
  preview,
  selectedId,
  onSelect,
  onFrame,
  onDropItem,
}: StageProps) {
  const scroll = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const zoomAnchor = useRef<{
    pageX: number;
    pageY: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const pan = useRef<{
    pointer: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const [viewWidth, setViewWidth] = useState(0);
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  const [proposal, setProposal] = useState<{ id: string; rect: Rect } | null>(
    null,
  );
  const [dropActive, setDropActive] = useState(false);
  const [panning, setPanning] = useState(false);
  const [space, setSpace] = useState(false);
  const hover = useRef(false);
  const page = doc.pages[device];
  const inset = preview ? 0 : Math.round(clamp(viewWidth * 0.046, 14, 52));
  const fit = Math.max(0.02, Math.min(1, (viewWidth - inset * 2) / page.w));
  const scale = preview ? fit : (manualZoom ?? fit);
  const width = page.w * scale;
  const height = page.h * scale;
  const selected = doc.items.find((item) => item.id === selectedId);
  const selectedRect =
    selected &&
    (proposal?.id === selected.id ? proposal.rect : selected.frames[device]);

  useLayoutEffect(() => {
    const el = scroll.current!;
    const update = () => setViewWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    setManualZoom(null);
    setProposal(null);
    setDropActive(false);
    setSpace(false);
    gesture.current = null;
    pan.current = null;
    setPanning(false);
    scroll.current?.scrollTo(0, 0);
  }, [device, preview]);

  useEffect(() => {
    if (preview) return;
    const el = scroll.current!;
    const zoomAtCursor = (event: WheelEvent) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        gesture.current ||
        !board.current
      )
        return;
      event.preventDefault();
      const bounds = board.current.getBoundingClientRect();
      const current = bounds.width / page.w;
      const dy =
        event.deltaY *
        (event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? el.clientHeight
            : 1);
      const next = clamp(
        current * Math.exp(-dy * 0.006),
        Math.min(0.1, fit),
        3,
      );
      if (current === next) return;
      zoomAnchor.current = {
        pageX: (event.clientX - bounds.left) / current,
        pageY: (event.clientY - bounds.top) / current,
        clientX: event.clientX,
        clientY: event.clientY,
      };
      setManualZoom(next);
    };
    el.addEventListener("wheel", zoomAtCursor, { passive: false });
    return () => el.removeEventListener("wheel", zoomAtCursor);
  }, [preview, page.w, fit]);

  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    if (!anchor || !board.current) return;
    const bounds = board.current.getBoundingClientRect();
    scroll.current?.scrollBy(
      bounds.left + scale * anchor.pageX - anchor.clientX,
      bounds.top + scale * anchor.pageY - anchor.clientY,
    );
    zoomAnchor.current = null;
  }, [scale]);

  useEffect(() => {
    if (preview) return;
    function spaceDown(e: globalThis.KeyboardEvent) {
      if (e.code !== "Space" || !hover.current || e.repeat) return;
      if (
        (e.target as HTMLElement)?.closest(
          'input, textarea, select, [contenteditable="true"], button:not(.sv-item-hit)',
        )
      )
        return;
      e.preventDefault();
      setSpace(true);
    }
    const clearSpace = () => setSpace(false);
    const spaceUp = (e: globalThis.KeyboardEvent) => {
      if (e.code === "Space") clearSpace();
    };
    window.addEventListener("keydown", spaceDown);
    window.addEventListener("keyup", spaceUp);
    window.addEventListener("blur", clearSpace);
    return () => {
      window.removeEventListener("keydown", spaceDown);
      window.removeEventListener("keyup", spaceUp);
      window.removeEventListener("blur", clearSpace);
    };
  }, [preview]);

  useEffect(() => {
    if (preview) return;
    const receive = (event: Event) => {
      const detail = (
        event as CustomEvent<{ key: string; clientX: number; clientY: number }>
      ).detail;
      const bounds = board.current?.getBoundingClientRect();
      if (!bounds || !detail || typeof detail.key !== "string") return;
      if (
        detail.clientX < bounds.left ||
        detail.clientX > bounds.right ||
        detail.clientY < bounds.top ||
        detail.clientY > bounds.bottom
      )
        return;
      onDropItem(
        detail.key,
        Math.round((detail.clientX - bounds.left) / scale),
        Math.round((detail.clientY - bounds.top) / scale),
      );
    };
    window.addEventListener("sugarv:canvas-drop", receive);
    return () => window.removeEventListener("sugarv:canvas-drop", receive);
  }, [onDropItem, preview, scale]);

  function point(clientX: number, clientY: number): Cursor {
    const bounds = board.current!.getBoundingClientRect();
    return {
      x: (clientX - bounds.left) / scale,
      y: (clientY - bounds.top) / scale,
    };
  }

  function start(
    e: PointerEvent<HTMLButtonElement>,
    item: CanvasItem,
    operation: Operation,
  ) {
    if (
      preview ||
      e.button !== 0 ||
      !e.isPrimary ||
      gesture.current ||
      pan.current
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    if (operation === "move") e.currentTarget.focus({ preventScroll: true });
    onSelect(item.id);
    gesture.current = {
      id: item.id,
      pointer: e.pointerId,
      frame: item.frames[device],
      operation,
      origin: point(e.clientX, e.clientY),
    };
    board.current!.setPointerCapture(e.pointerId);
  }

  function gestureFrame(active: Gesture, e: PointerEvent): Rect {
    const here = point(e.clientX, e.clientY);
    return changeFrame(
      active.frame,
      active.operation,
      here.x - active.origin.x,
      here.y - active.origin.y,
      page,
    );
  }

  function move(e: PointerEvent) {
    const active = gesture.current;
    if (!active || active.pointer !== e.pointerId) return;
    const rect = gestureFrame(active, e);
    setProposal({ id: active.id, rect });
  }

  function finish(e: PointerEvent, commit: boolean) {
    const active = gesture.current;
    if (!active || active.pointer !== e.pointerId) return;
    gesture.current = null;
    setProposal(null);
    if (commit) {
      const rect = gestureFrame(active, e);
      if (!same(rect, active.frame)) onFrame(active.id, rect);
    }
    if (board.current?.hasPointerCapture(e.pointerId))
      board.current.releasePointerCapture(e.pointerId);
  }

  function keyMove(
    e: KeyboardEvent<HTMLButtonElement>,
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
      page,
    );
    if (!same(frame, next)) onFrame(item.id, next);
  }

  function drop(e: DragEvent) {
    if (preview || !e.dataTransfer.types.includes(mime)) return;
    e.preventDefault();
    setDropActive(false);
    const key = e.dataTransfer.getData(mime);
    const p = point(e.clientX, e.clientY);
    if (key) onDropItem(key, Math.round(p.x), Math.round(p.y));
  }

  function stepZoom(direction: number) {
    const next =
      direction > 0
        ? zoomLevels.find((level) => level > scale + 0.005)
        : [...zoomLevels].reverse().find((level) => level < scale - 0.005);
    if (next) setManualZoom(next);
  }

  function startPan(e: PointerEvent<HTMLDivElement>) {
    if (
      preview ||
      gesture.current ||
      !e.isPrimary ||
      (e.button !== 1 && !(space && e.button === 0))
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    pan.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: e.currentTarget.scrollLeft,
      top: e.currentTarget.scrollTop,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setPanning(true);
  }

  function movePan(e: PointerEvent<HTMLDivElement>) {
    const active = pan.current;
    if (!active || active.pointer !== e.pointerId) return;
    e.currentTarget.scrollTo(
      active.left + active.x - e.clientX,
      active.top + active.y - e.clientY,
    );
  }

  function endPan(e: PointerEvent<HTMLDivElement>) {
    if (pan.current?.pointer !== e.pointerId) return;
    pan.current = null;
    setPanning(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  }

  const DeviceIcon = device === "desktop" ? Monitor : Smartphone;
  return (
    <section
      className={"sv-stage" + (preview ? " sv-stage-preview" : "")}
      aria-label={preview ? "网页预览" : "画布工作区"}
    >
      <div
        ref={scroll}
        className="sv-stage-scroll"
        data-pan={panning ? "active" : space ? "ready" : undefined}
        onPointerEnter={() => {
          hover.current = true;
        }}
        onPointerLeave={() => {
          hover.current = false;
        }}
        onPointerDownCapture={startPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <div
          className="sv-stage-plane"
          style={{ minWidth: width + inset * 2, paddingInline: inset }}
          onPointerDown={(e) => {
            if (
              !preview &&
              e.button === 0 &&
              !(e.target as Element).closest("[data-item-id],.sv-size-grip")
            )
              onSelect(null);
          }}
        >
          <div className="sv-stage-page" style={{ width }}>
            {!preview && (
              <div className="sv-stage-caption">
                <span>
                  <DeviceIcon size={14} strokeWidth={1.65} />
                  {device === "desktop" ? "桌面画布" : "手机画布"}
                </span>
                <span className="sv-stage-dimensions">
                  {page.w} × {page.h}
                </span>
              </div>
            )}
            <div
              className={"sv-page-extent" + (dropActive ? " sv-drag-over" : "")}
              style={{ width, height }}
            >
              <div
                className="sv-artboard"
                ref={board}
                data-testid="artboard"
                data-device={device}
                data-edit={!preview}
                aria-label={device === "desktop" ? "桌面页面" : "手机页面"}
                style={
                  {
                    width: page.w,
                    height: page.h,
                    transform: "scale(" + scale + ")",
                    backgroundColor: doc.background,
                    "--sv-grip": 7 / scale + "px",
                    "--sv-line": 1 / scale + "px",
                    "--sv-hit": 17 / scale + "px",
                  } as CSSProperties
                }
                onPointerMove={move}
                onPointerUp={(e) => finish(e, true)}
                onPointerCancel={(e) => finish(e, false)}
                onLostPointerCapture={(e) => finish(e, false)}
                onDragOver={(e) => {
                  if (!preview && e.dataTransfer.types.includes(mime)) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                    setDropActive(true);
                  }
                }}
                onDragLeave={(e) => {
                  if (
                    !(e.relatedTarget instanceof Node) ||
                    !e.currentTarget.contains(e.relatedTarget)
                  )
                    setDropActive(false);
                }}
                onDrop={drop}
              >
                {doc.items.map((item) => {
                  const rect =
                    proposal?.id === item.id
                      ? proposal.rect
                      : item.frames[device];
                  return (
                    <div
                      key={item.id}
                      className="sv-page-object"
                      data-item-id={item.id}
                      data-kind={item.kind}
                      style={atFrame(rect)}
                    >
                      <div className="sv-object-content" inert={!preview}>
                        <Content item={item} device={device} edit={!preview} />
                      </div>
                      {!preview && (
                        <button
                          className="sv-item-hit"
                          type="button"
                          aria-label={
                            "选择" + (item.text?.slice(0, 26) || itemName(item))
                          }
                          onFocus={() => onSelect(item.id)}
                          onKeyDown={(e) => keyMove(e, item, "move")}
                          onPointerDown={(e) => start(e, item, "move")}
                          onClick={() => onSelect(item.id)}
                        />
                      )}
                    </div>
                  );
                })}
                {!preview && selected && selectedRect && (
                  <div className="sv-selection" style={atFrame(selectedRect)}>
                    {(Object.keys(grips) as (keyof typeof grips)[]).map(
                      (grip) => (
                        <button
                          key={grip}
                          type="button"
                          className="sv-size-grip"
                          data-grip={grip}
                          aria-label={"调整" + grips[grip] + "尺寸"}
                          onPointerDown={(e) => start(e, selected, grip)}
                          onKeyDown={(e) => keyMove(e, selected, grip)}
                        />
                      ),
                    )}
                  </div>
                )}
              </div>
              {!preview && !doc.items.length && (
                <div className="sv-empty-canvas">
                  <MousePointer2 size={23} strokeWidth={1.45} />
                  <span>将组件拖到这里</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {!preview && (
        <div className="sv-stage-zoom" role="toolbar" aria-label="画布缩放">
          <button
            type="button"
            onClick={() => stepZoom(-1)}
            aria-label="缩小画布"
            title="缩小"
            disabled={scale <= zoomLevels[0]}
          >
            <Minus size={15} />
          </button>
          <output aria-label="缩放比例">{Math.round(scale * 100)}%</output>
          <button
            type="button"
            onClick={() => stepZoom(1)}
            aria-label="放大画布"
            title="放大"
            disabled={scale >= zoomLevels[zoomLevels.length - 1]}
          >
            <Plus size={15} />
          </button>
          <i aria-hidden="true" />
          <button
            type="button"
            onClick={() => {
              setManualZoom(null);
              scroll.current?.scrollTo(0, 0);
            }}
            aria-label="适应画布宽度"
            title="适应宽度"
          >
            <Maximize size={15} />
          </button>
        </div>
      )}
    </section>
  );
}

export default Stage;
