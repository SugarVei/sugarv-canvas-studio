import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, ExternalLink, Save, X } from "lucide-react";
import { getSyncItemSource, resolveItemSource, type ItemSourceResult } from "./itemSource";
import { openMinimalSourceEditor } from "./minimalSourceEditor";
import { itemName, type CanvasItem, type Device } from "./model";

type Props = {
  item: CanvasItem;
  device: Device;
  anchorRect: DOMRect;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClose: () => void;
  onUpdateHtml?: (html: string) => void;
};

type MinimalOverlayProps = {
  code: string;
  editable: boolean;
  onSave?: (nextCode: string) => void;
  onClose: () => void;
};

function MinimalOverlayEditor({ code, editable, onSave, onClose }: MinimalOverlayProps) {
  const [draft, setDraft] = useState(code);
  const [baseline, setBaseline] = useState(code);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setDraft(code);
    setBaseline(code);
  }, [code]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (editable && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        onSave?.(draft);
        setBaseline(draft);
        setSaved(true);
        window.setTimeout(() => setSaved(false), 1200);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [draft, editable, onClose, onSave]);

  const dirty = draft !== baseline;

  return createPortal(
    <div
      className="sv-minimal-editor-overlay"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="sv-minimal-editor-actions">
        {editable && (
          <button
            type="button"
            className={
              "sv-minimal-icon-btn" +
              (dirty ? " is-dirty" : "") +
              (saved ? " is-done" : "")
            }
            aria-label="保存"
            onClick={() => {
              onSave?.(draft);
              setBaseline(draft);
              setSaved(true);
              window.setTimeout(() => setSaved(false), 1200);
            }}
          >
            {saved ? <Check size={15} /> : <Save size={15} />}
          </button>
        )}
        <button
          type="button"
          className={"sv-minimal-icon-btn" + (copied ? " is-done" : "")}
          aria-label="复制"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1200);
            } catch {
              // Ignore clipboard error
            }
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
        <button
          type="button"
          className="sv-minimal-icon-btn"
          aria-label="关闭"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>
      <div className="sv-minimal-editor-wrap">
        <textarea
          className="sv-minimal-editor-area"
          spellCheck={false}
          readOnly={!editable}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (editable && e.key === "Tab") {
              e.preventDefault();
              const target = e.currentTarget;
              const start = target.selectionStart;
              const end = target.selectionEnd;
              const next = draft.slice(0, start) + "  " + draft.slice(end);
              setDraft(next);
              requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + 2;
              });
            }
          }}
        />
      </div>
    </div>,
    document.body,
  );
}

export function ItemSourcePopover({
  item,
  device,
  anchorRect,
  onMouseEnter,
  onMouseLeave,
  onClose,
  onUpdateHtml,
}: Props) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<ItemSourceResult | null>(() =>
    getSyncItemSource(item, device),
  );
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: anchorRect.right + 12,
    top: anchorRect.top,
  });
  const [fallbackEditorOpen, setFallbackEditorOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const sync = getSyncItemSource(item, device);
    if (sync) {
      setSource(sync);
      setError("");
      return () => {
        active = false;
      };
    }
    setSource(null);
    setError("");
    resolveItemSource(item, device)
      .then((res) => {
        if (active) setSource(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "源码未能载入");
        }
      });
    return () => {
      active = false;
    };
  }, [item, device]);

  useLayoutEffect(() => {
    const el = popoverRef.current;
    const width = el?.offsetWidth || Math.min(440, window.innerWidth - 24);
    const height = el?.offsetHeight || 340;
    const margin = 14;
    const gap = 10;

    let left = anchorRect.right + gap;
    if (left + width > window.innerWidth - margin) {
      const leftSide = anchorRect.left - width - gap;
      left = leftSide >= margin ? leftSide : Math.max(margin, window.innerWidth - width - margin);
    }

    const centeredTop = anchorRect.top + anchorRect.height / 2 - height / 2;
    const top = Math.max(
      margin,
      Math.min(centeredTop, window.innerHeight - height - margin),
    );
    setPos({ left: Math.round(left), top: Math.round(top) });
  }, [anchorRect, source, error]);

  const code = source?.code ?? "";
  const editable = Boolean(source?.editable && onUpdateHtml);

  const handleOpenEditor = () => {
    if (!source) return;
    const opened = openMinimalSourceEditor({
      code: source.code,
      editable,
      onSave: editable
        ? (nextHtml) => {
            onUpdateHtml?.(nextHtml);
            setSource((prev) => (prev ? { ...prev, code: nextHtml } : prev));
          }
        : undefined,
    });
    if (opened) {
      onClose();
    } else {
      setFallbackEditorOpen(true);
    }
  };

  return (
    <>
      {createPortal(
        <div
          ref={popoverRef}
          className="sv-source-popover"
          role="dialog"
          aria-label={itemName(item) + " 源码"}
          style={{ left: pos.left, top: pos.top }}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          <div className="sv-source-popover-head">
            <span className="sv-source-popover-title">{itemName(item)}</span>
            <div className="sv-source-popover-actions">
              <button
                type="button"
                className="sv-source-popover-btn"
                disabled={!source}
                onClick={async () => {
                  if (!source) return;
                  try {
                    await navigator.clipboard.writeText(source.code);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1200);
                  } catch {
                    // Ignore clipboard error
                  }
                }}
              >
                {copied ? <Check size={12.5} /> : <Copy size={12.5} />}
                <span>{copied ? "已复制" : "复制"}</span>
              </button>
              <button
                type="button"
                className="sv-source-popover-btn is-primary"
                disabled={!source}
                onClick={handleOpenEditor}
              >
                <ExternalLink size={12.5} />
                <span>编辑源码</span>
              </button>
            </div>
          </div>
          <div className="sv-source-popover-body">
            {source ? (
              <pre>
                <code>{code}</code>
              </pre>
            ) : (
              <p className="sv-source-popover-status">
                {error || "正在加载源码…"}
              </p>
            )}
          </div>
        </div>,
        document.body,
      )}
      {fallbackEditorOpen && source && (
        <MinimalOverlayEditor
          code={source.code}
          editable={editable}
          onSave={
            editable
              ? (nextHtml) => {
                  onUpdateHtml?.(nextHtml);
                  setSource((prev) => (prev ? { ...prev, code: nextHtml } : prev));
                }
              : undefined
          }
          onClose={() => setFallbackEditorOpen(false)}
        />
      )}
    </>
  );
}
