import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { createProject, type Project } from "./model";
import { exampleProject } from "./example";
import { loadDraft, saveDraft } from "./storage";
import { DraftConflictError, loadAccountDraft, saveAccountDraft } from "./cloudStorage";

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

type SaveSession = {
  ownerId?: string;
  controller: AbortController;
  revision: number | null;
  loaded: boolean;
  conflict: boolean;
  stored: Project | null;
  pending: Project | null;
  saving: Promise<boolean> | null;
};

export function useProject(ownerId?: string) {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    doc: createProject(), past: [], future: [],
  }));
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<"new" | "saving" | "saved" | "error">("saving");
  const [loadError, setLoadError] = useState(false);
  const [saveIssue, setSaveIssue] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const latest = useRef(state.doc);
  latest.current = state.doc;
  const current = useRef<SaveSession | null>(null);

  useEffect(() => {
    const session: SaveSession = {
      ownerId, controller: new AbortController(), revision: null, loaded: false,
      conflict: false, stored: null, pending: null, saving: null,
    };
    current.current = session;
    const { signal } = session.controller;
    async function load() {
      try {
        let doc: Project | null;
        if (ownerId) {
          const draft = await loadAccountDraft(ownerId, signal);
          doc = draft?.project ?? null;
          session.revision = draft?.revision ?? null;
        } else {
          doc = await loadDraft();
        }
        if (signal.aborted) return;
        session.loaded = true;
        const initial = doc ?? (ownerId ? createProject() : exampleProject());
        // Two devices may open the same empty account. Only an actual edit or
        // explicit save creates its first row.
        session.stored = ownerId ? initial : doc;
        dispatch({ type: "load", doc: initial });
        setStatus(doc ? "saved" : ownerId ? "new" : "saving");
        setReady(true);
      } catch {
        if (signal.aborted) return;
        setLoadError(true);
        setStatus("error");
        setSaveIssue(ownerId
          ? "无法读取账号草稿。请检查网络及登录状态，再刷新重试。"
          : "无法读取本地草稿，请检查浏览器存储权限。");
        if (!ownerId) {
          dispatch({ type: "load", doc: exampleProject() });
          setReady(true);
        }
      }
    }
    setReady(false);
    setLoadError(false);
    setSaveIssue(null);
    setConflict(false);
    setStatus("saving");
    void load();
    return () => {
      session.controller.abort();
      session.pending = null;
    };
  }, [ownerId]);

  const persist = useCallback((doc: Project, explicit = false): Promise<boolean> => {
    const session = current.current;
    if (!session || session.ownerId !== ownerId || session.controller.signal.aborted ||
      session.conflict || (ownerId && !session.loaded)) return Promise.resolve(false);
    if (explicit && ownerId && session.revision === null) session.stored = null;
    session.pending = doc;
    if (session.saving) return session.saving;
    if (session.stored === doc) {
      session.pending = null;
      return Promise.resolve(true);
    }

    const { signal } = session.controller;
    setStatus("saving");
    // Keep one write in flight, coalescing later edits. Acknowledging an older
    // snapshot advances the revision before we write the newest queued one.
    session.saving = Promise.resolve().then(async () => {
      try {
        while (!signal.aborted && session.pending) {
          const next = session.pending;
          session.pending = null;
          if (next === session.stored) continue;
          if (ownerId) {
            session.revision = await saveAccountDraft(ownerId, next, session.revision, signal);
          } else {
            await saveDraft(next);
          }
          session.stored = next;
        }
        if (signal.aborted) return false;
        setLoadError(false);
        setSaveIssue(null);
        if (session.stored === latest.current) setStatus("saved");
        return true;
      } catch (error) {
        if (signal.aborted) return false;
        session.conflict = error instanceof DraftConflictError;
        setConflict(session.conflict);
        setSaveIssue(error instanceof DraftConflictError ? error.message : ownerId
          ? "账号草稿未能同步。请检查网络后点击保存，或下载当前草稿备份。"
          : "本地草稿未保存。请检查浏览器存储空间。");
        setStatus("error");
        return false;
      } finally {
        session.saving = null;
      }
    });
    return session.saving;
  }, [ownerId]);

  useEffect(() => {
    if (ready && !loadError) void persist(state.doc);
  }, [state.doc, persist, ready, loadError]);

  const change = useCallback(
    (apply: (d: Project) => Project) => dispatch({ type: "change", apply }), [],
  );
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const save = useCallback(() => persist(latest.current, true), [persist]);
  const downloadDraftBackup = useCallback(() => {
    const doc = latest.current;
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = (doc.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "SugarV Canvas") + "-草稿备份.json";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, []);
  return {
    doc: state.doc, ready, status, loadError, saveIssue, conflict,
    change, undo, redo, save, downloadDraftBackup,
    canUndo: state.past.length > 0, canRedo: state.future.length > 0,
  };
}
