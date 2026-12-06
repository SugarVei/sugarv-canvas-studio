import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readComponentFiles, type LibraryEntry, type UiComponent } from "./componentFormat";
import { loadComponents, saveComponents } from "./storage";
import { loadAccountComponents, saveAccountComponents } from "./cloudStorage";

declare const __SUGARV_UI_INDEX__: LibraryEntry[];
const builtIn = __SUGARV_UI_INDEX__;
const cache = new Map<string, Promise<string>>();

export async function resolveComponent(entry: LibraryEntry): Promise<UiComponent> {
  if ("html" in entry) return entry;
  const { file, ...info } = entry;
  let pending = cache.get(file);
  if (!pending) {
    pending = (async () => {
      if (location.protocol === "file:") {
        throw new Error("请用「打开工作台」启动本机服务，或导入下载的组件包");
      }
      const response = await fetch(import.meta.env.BASE_URL + file);
      if (!response.ok) throw new Error("组件未能载入，请重试");
      const html = await response.json();
      if (typeof html !== "string" || !html.trim()) throw new Error("组件文件无效");
      return html;
    })();
    cache.set(file, pending);
    pending.catch(() => cache.delete(file));
  }
  return { ...info, html: await pending };
}

export function useComponentLibrary(message: (text: string) => void, ownerId?: string) {
  const [local, setLocal] = useState<UiComponent[]>([]);
  const [busy, setBusy] = useState(false);
  const session = useRef<{
    scope?: string;
    controller: AbortController;
    importing: boolean;
    refresh: () => void;
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let request = 0;
    const refresh = () => {
      const current = ++request;
      const read = ownerId ? loadAccountComponents(ownerId, signal) : loadComponents();
      read.then(rows => {
        if (!signal.aborted && current === request) setLocal(rows);
      }).catch(() => {
        if (!signal.aborted && current === request) {
          message(ownerId ? "无法读取账号组件，请检查网络或登录状态。" : "此浏览器暂时无法读取已导入的组件");
        }
      });
    };
    session.current = { scope: ownerId, controller, importing: false, refresh };
    setLocal([]);
    setBusy(false);
    refresh();
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.removeEventListener("focus", refresh); };
  }, [message, ownerId]);

  const entries = useMemo(() => {
    const merged = new Map(builtIn.map(entry => [entry.id, entry]));
    for (const entry of local) {
      const thumbnail = merged.get(entry.id)?.thumbnail;
      merged.set(entry.id, { ...entry, thumbnail: thumbnail ?? entry.thumbnail });
    }
    return merged;
  }, [local]);

  const importFiles = useCallback(async (files: File[]) => {
    const active = session.current;
    if (!active || active.scope !== ownerId || active.controller.signal.aborted || active.importing) return false;
    active.importing = true;
    setBusy(true);
    const { signal } = active.controller;
    try {
      const components = await readComponentFiles(files);
      if (signal.aborted || !components.length) return false;
      if (ownerId) await saveAccountComponents(ownerId, components, signal);
      else await saveComponents(components);
      if (signal.aborted) return false;
      setLocal(current => {
        const combined = new Map(current.map(entry => [entry.id, entry]));
        for (const entry of components) combined.set(entry.id, entry);
        return [...combined.values()];
      });
      active.refresh();
      message(`已导入 ${components.length} 个 UI 组件`);
      return true;
    } catch (error) {
      if (!signal.aborted) {
        message(error instanceof Error && !(error instanceof DOMException)
          ? error.message : ownerId ? "组件未能保存到账号，请检查网络后重试。" : "导入失败，请检查浏览器存储空间");
      }
      return false;
    } finally {
      active.importing = false;
      if (!signal.aborted) setBusy(false);
    }
  }, [message, ownerId]);
  const localIds = useMemo(() => new Set(local.map(entry => entry.id)), [local]);
  return { entries, localIds, busy, importFiles, accountScoped: Boolean(ownerId) };
}
