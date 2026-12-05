import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { ComponentFrame } from "./ComponentFrame";
import type { LibraryEntry, UiComponent } from "./componentFormat";
import { resolveComponent } from "./useComponentLibrary";

export function ComponentPreview({ entry, onClose, onAdd }: {
  entry: LibraryEntry;
  onClose: () => void;
  onAdd: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [component, setComponent] = useState<UiComponent | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    let active = true;
    resolveComponent(entry).then(value => { if (active) setComponent(value); })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : "组件未能载入"); });
    return () => { active = false; modal.close(); };
  }, [entry]);
  return <dialog ref={dialog} className="ui-component-preview" aria-labelledby="component-preview-title"
    onCancel={onClose} onClick={e => { if (e.target === dialog.current) onClose(); }}
    onKeyDown={e => e.stopPropagation()}>
    <div className="ui-preview-inner">
      <header>
        <div><small>{entry.category} · {entry.id}</small><h2 id="component-preview-title">{entry.name}</h2></div>
        <button type="button" className="card-action-btn" aria-label="关闭组件预览" onClick={onClose}><X size={18}/></button>
      </header>
      <div className="ui-preview-stage" style={{ width: entry.width, height: entry.height }}>
        {component ? <ComponentFrame component={component}/> :
          <p role="status">{error || "正在载入组件…"}</p>}
      </div>
      <footer><span>{entry.width} × {entry.height}</span>
        <button type="button" disabled={!component} onClick={onAdd}><Plus size={15}/>添加到画布</button>
      </footer>
    </div>
  </dialog>;
}
