import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { createProject, type Project } from "./model";
import { exampleProject } from "./example";
import { loadDraft, saveDraft } from "./storage";

type State = { doc: Project; past: Project[]; future: Project[] };
type Action =
  | { type: "load"; doc: Project }
  | { type: "change"; apply: (doc: Project) => Project }
  | { type: "undo" | "redo" };
function reducer(s: State, a: Action): State {
  if (a.type === "load") return { doc: a.doc, past: [], future: [] };
  if (a.type === "undo")
    return s.past.length
      ? {
          doc: s.past[s.past.length - 1],
          past: s.past.slice(0, -1),
          future: [s.doc, ...s.future],
        }
      : s;
  if (a.type === "redo")
    return s.future.length
      ? {
          doc: s.future[0],
          past: [...s.past, s.doc],
          future: s.future.slice(1),
        }
      : s;
  if (a.type === "change") {
    const next = a.apply(s.doc);
    return next === s.doc
      ? s
      : { doc: next, past: [...s.past.slice(-59), s.doc], future: [] };
  }
  return s;
}

export function useProject() {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    doc: createProject(),
    past: [],
    future: [],
  }));
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<"saving" | "saved" | "error">("saving");
  const [loadError, setLoadError] = useState(false);
  const latest = useRef(state.doc);
  latest.current = state.doc;
  const stored = useRef<Project | null>(null);
  useEffect(() => {
    let alive = true;
    loadDraft()
      .then((d) => {
        if (!alive) return;
        const initial = d ?? exampleProject();
        stored.current = d;
        dispatch({ type: "load", doc: initial });
        setStatus(d ? "saved" : "saving");
        setReady(true);
      })
      .catch(() => {
        if (alive) {
          dispatch({ type: "load", doc: exampleProject() });
          setLoadError(true);
          setReady(true);
          setStatus("error");
        }
      });
    return () => {
      alive = false;
    };
  }, []);
  const persist = useCallback(async (doc: Project) => {
    setStatus("saving");
    try {
      await saveDraft(doc);
      stored.current = doc;
      if (latest.current === doc) setStatus("saved");
      return true;
    } catch {
      if (latest.current === doc) setStatus("error");
      return false;
    }
  }, []);
  useEffect(() => {
    if (!ready || loadError) return;
    if (stored.current === state.doc) {
      setStatus("saved");
      return;
    }
    // Submit immediately so a reload directly after a drag still saves that change.
    void persist(state.doc);
  }, [state.doc, persist, ready, loadError]);
  const change = useCallback(
    (apply: (d: Project) => Project) => dispatch({ type: "change", apply }),
    [],
  );
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const save = useCallback(async () => {
    const ok = await persist(latest.current);
    if (ok) setLoadError(false);
    return ok;
  }, [persist]);
  return {
    doc: state.doc,
    ready,
    status,
    loadError,
    change,
    undo,
    redo,
    save,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
