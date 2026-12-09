import { usePreferenceKey } from "./workspaceScope";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

export type FloatingCardSide = "left" | "right";
export type ResizeEdge = "e" | "w" | "s" | "se" | "sw";

type CardRect = {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
};

type StoredCards = {
  left?: CardRect | null;
  right?: CardRect | null;
};

const STORAGE_KEY = "sugarv:floating-cards:v2";
const MARGIN_X = 16;
const TOP_SAFE = 72;
const BOTTOM_SAFE = 80;
const DEFAULT_TOP = 80;
const NARROW_QUERY = "(max-width: 860px)";

const LIMITS: Record<
  FloatingCardSide,
  { defaultW: number; defaultH?: number; minW: number; maxW: number; minH: number }
> = {
  left: { defaultW: 420, defaultH: 560, minW: 312, maxW: 720, minH: 250 },
  right: { defaultW: 268, minW: 240, maxW: 460, minH: 240 },
};

function readStored(key: string): StoredCards {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredCards;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStored(key: string, next: StoredCards) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function clampRect(
  side: FloatingCardSide,
  rect: { x: number; y: number; w: number; h?: number },
): { x: number; y: number; w: number; h?: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const lim = LIMITS[side];
  const maxW = Math.min(lim.maxW, vw - 24);
  const w = Math.round(Math.max(lim.minW, Math.min(maxW, rect.w)));
  const maxH = Math.max(lim.minH, vh - TOP_SAFE - BOTTOM_SAFE);
  const h =
    rect.h !== undefined
      ? Math.round(Math.max(lim.minH, Math.min(maxH, rect.h)))
      : undefined;
  const effH = h ?? lim.defaultH ?? 420;
  const maxX = Math.max(12, vw - w - 12);
  const maxY = Math.max(TOP_SAFE, vh - Math.min(effH, maxH) - BOTTOM_SAFE);
  return {
    x: Math.round(Math.max(12, Math.min(maxX, rect.x))),
    y: Math.round(Math.max(TOP_SAFE, Math.min(maxY, rect.y))),
    w,
    h,
  };
}

function defaultPos(side: FloatingCardSide, width: number) {
  const vw = window.innerWidth;
  const x =
    side === "left" ? MARGIN_X : Math.max(MARGIN_X, vw - width - MARGIN_X);
  return { x, y: DEFAULT_TOP };
}

export type FloatingCardBinding = {
  ref: RefObject<HTMLElement | null>;
  style: CSSProperties;
  isDragging: boolean;
  isResizing: boolean;
  isSnapping: boolean;
  isNarrow: boolean;
  width: number;
  onHeaderPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onResizePointerDown: (edge: ResizeEdge, e: ReactPointerEvent<HTMLElement>) => void;
  onCardPointerDown: () => void;
};

export function useFloatingCards() {
  const storageKey = usePreferenceKey(STORAGE_KEY);
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia(NARROW_QUERY).matches
      : false,
  );
  const [stored, setStored] = useState<StoredCards>(() =>
    typeof window !== "undefined" ? readStored(storageKey) : {},
  );
  const [activeAction, setActiveAction] = useState<
    | { kind: "drag"; side: FloatingCardSide }
    | { kind: "resize"; side: FloatingCardSide }
    | null
  >(null);
  const [snapping, setSnapping] = useState(false);
  const [zOrder, setZOrder] = useState<{ left: number; right: number }>({
    left: 30,
    right: 31,
  });
  const topZ = useRef(31);
  const leftRef = useRef<HTMLElement | null>(null);
  const rightRef = useRef<HTMLElement | null>(null);
  const [, bumpViewport] = useState(0);

  const gestureRef = useRef<{
    kind: "drag" | "resize";
    side: FloatingCardSide;
    edge?: ResizeEdge;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    hasExplicitH: boolean;
  } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY);
    const onMq = () => setIsNarrow(mq.matches);
    const onResize = () => {
      bumpViewport((n) => n + 1);
      setStored((prev) => {
        const next: StoredCards = { ...prev };
        let changed = false;
        (["left", "right"] as const).forEach((side) => {
          const item = prev[side];
          if (!item) return;
          const lim = LIMITS[side];
          const w = item.w ?? lim.defaultW;
          const def = defaultPos(side, w);
          const clamped = clampRect(side, {
            x: item.x ?? def.x,
            y: item.y ?? def.y,
            w,
            h: item.h,
          });
          if (
            clamped.x !== item.x ||
            clamped.y !== item.y ||
            clamped.w !== item.w ||
            clamped.h !== item.h
          ) {
            next[side] = clamped;
            changed = true;
          }
        });
        if (changed) writeStored(storageKey, next);
        return changed ? next : prev;
      });
    };
    mq.addEventListener("change", onMq);
    window.addEventListener("resize", onResize);
    return () => {
      mq.removeEventListener("change", onMq);
      window.removeEventListener("resize", onResize);
    };
  }, [storageKey]);

  useLayoutEffect(() => {
    if (isNarrow) return;
    bumpViewport((n) => n + 1);
  }, [isNarrow]);

  const bringToFront = useCallback((side: FloatingCardSide) => {
    topZ.current = Math.min(38, topZ.current + 1);
    if (topZ.current >= 38) {
      topZ.current = 31;
      setZOrder(
        side === "left" ? { left: 31, right: 30 } : { left: 30, right: 31 },
      );
      return;
    }
    setZOrder((prev) => ({ ...prev, [side]: topZ.current }));
  }, []);

  useEffect(() => {
    if (!activeAction) return;
    const onMove = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const lim = LIMITS[g.side];
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (g.kind === "drag") {
        const clamped = clampRect(g.side, {
          x: g.origX + dx,
          y: g.origY + dy,
          w: g.origW,
          h: g.hasExplicitH ? g.origH : undefined,
        });
        setStored((prev) => ({
          ...prev,
          [g.side]: {
            ...(prev[g.side] ?? {}),
            x: clamped.x,
            y: clamped.y,
            w: prev[g.side]?.w,
            h: prev[g.side]?.h,
          },
        }));
        return;
      }

      // Multi-edge / corner resize
      const edge = g.edge!;
      let nextX = g.origX;
      let nextW = g.origW;
      let nextH = g.hasExplicitH ? g.origH : undefined;
      const maxW = Math.min(lim.maxW, vw - 24);
      const maxH = Math.max(lim.minH, vh - g.origY - BOTTOM_SAFE);

      if (edge.includes("e")) {
        nextW = Math.round(
          Math.max(lim.minW, Math.min(maxW, vw - g.origX - 12, g.origW + dx)),
        );
      }
      if (edge.includes("w")) {
        const rightEdge = g.origX + g.origW;
        const proposedW = g.origW - dx;
        nextW = Math.round(
          Math.max(lim.minW, Math.min(maxW, rightEdge - 12, proposedW)),
        );
        nextX = rightEdge - nextW;
      }
      if (edge.includes("s")) {
        nextH = Math.round(Math.max(lim.minH, Math.min(maxH, g.origH + dy)));
      }

      setStored((prev) => ({
        ...prev,
        [g.side]: {
          x: nextX,
          y: g.origY,
          w: nextW,
          h: nextH,
        },
      }));
    };

    const onEnd = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      gestureRef.current = null;
      setActiveAction(null);
      setStored((prev) => {
        writeStored(storageKey, prev);
        return prev;
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
  }, [activeAction, storageKey]);

  const startDrag = useCallback(
    (side: FloatingCardSide, e: ReactPointerEvent<HTMLElement>) => {
      if (isNarrow || e.button !== 0 || !e.isPrimary) return;
      if ((e.target as HTMLElement).closest("button,input,select,textarea,a"))
        return;
      const cardEl = side === "left" ? leftRef.current : rightRef.current;
      if (!cardEl) return;
      e.preventDefault();
      bringToFront(side);
      const rect = cardEl.getBoundingClientRect();
      gestureRef.current = {
        kind: "drag",
        side,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: rect.left,
        origY: rect.top,
        origW: rect.width,
        origH: rect.height,
        hasExplicitH: stored[side]?.h !== undefined,
      };
      setSnapping(false);
      setActiveAction({ kind: "drag", side });
    },
    [bringToFront, isNarrow, stored],
  );

  const startResize = useCallback(
    (
      side: FloatingCardSide,
      edge: ResizeEdge,
      e: ReactPointerEvent<HTMLElement>,
    ) => {
      if (isNarrow || e.button !== 0 || !e.isPrimary) return;
      const cardEl = side === "left" ? leftRef.current : rightRef.current;
      if (!cardEl) return;
      e.preventDefault();
      e.stopPropagation();
      bringToFront(side);
      const rect = cardEl.getBoundingClientRect();
      gestureRef.current = {
        kind: "resize",
        side,
        edge,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: rect.left,
        origY: rect.top,
        origW: rect.width,
        origH: rect.height,
        hasExplicitH: stored[side]?.h !== undefined || edge.includes("s"),
      };
      setSnapping(false);
      setActiveAction({ kind: "resize", side });
    },
    [bringToFront, isNarrow, stored],
  );

  const resetPositions = useCallback(() => {
    setSnapping(true);
    setStored({});
    writeStored(storageKey, {});
    setTimeout(() => setSnapping(false), 380);
  }, [storageKey]);

  const hasModified = !isNarrow && Boolean(stored.left || stored.right);

  const buildBinding = (side: FloatingCardSide): FloatingCardBinding => {
    const ref = side === "left" ? leftRef : rightRef;
    const lim = LIMITS[side];
    const custom = stored[side];
    const maxW =
      typeof window !== "undefined"
        ? Math.min(lim.maxW, window.innerWidth - 24)
        : lim.maxW;
    const width = Math.round(
      Math.max(lim.minW, Math.min(maxW, custom?.w ?? lim.defaultW)),
    );
    const def = defaultPos(side, width);
    const x = custom?.x ?? def.x;
    const y = custom?.y ?? def.y;

    const style: CSSProperties = isNarrow
      ? {}
      : {
          left: x,
          top: y,
          width,
          ...(custom?.h !== undefined
            ? { height: custom.h, maxHeight: "none" }
            : {}),
          zIndex: zOrder[side],
        };

    return {
      ref,
      style,
      width,
      isDragging:
        activeAction?.kind === "drag" && activeAction.side === side,
      isResizing:
        activeAction?.kind === "resize" && activeAction.side === side,
      isSnapping: snapping,
      isNarrow,
      onHeaderPointerDown: (e) => startDrag(side, e),
      onResizePointerDown: (edge, e) => startResize(side, edge, e),
      onCardPointerDown: () => bringToFront(side),
    };
  };

  return {
    isNarrow,
    hasMoved: hasModified,
    resetPositions,
    leftCard: buildBinding("left"),
    rightCard: buildBinding("right"),
  };
}
