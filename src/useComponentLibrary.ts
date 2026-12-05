import { useCallback, useEffect, useMemo, useState } from "react";
import { readComponentFiles, type LibraryEntry, type UiComponent } from "./componentFormat";
import { loadComponents, saveComponents } from "./storage";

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

export function useComponentLibrary(message: (text: string) => void) {
  const [local, setLocal] = useState<UiComponent[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    let request = 0;
    const refresh = () => {
      const current = ++request;
      loadComponents().then(rows => {
        if (active && current === request) setLocal(rows);
      }).catch(() => {
        if (active) message("此浏览器暂时无法读取已导入的组件");
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [message]);

  const entries = useMemo(() => {
    const merged = new Map(builtIn.map(entry => [entry.id, entry]));
    for (const entry of local) {
      const thumbnail = merged.get(entry.id)?.thumbnail;
      merged.set(entry.id, { ...entry, thumbnail: thumbnail ?? entry.thumbnail });
    }
    return merged;
  }, [local]);

  const importFiles = useCallback(async (files: File[]) => {
    setBusy(true);
    try {
      const components = await readComponentFiles(files);
      await saveComponents(components);
      setLocal(current => {
        const combined = new Map(current.map(entry => [entry.id, entry]));
        for (const entry of components) combined.set(entry.id, entry);
        return [...combined.values()];
      });
      message(`已导入 ${components.length} 个 UI 组件`);
      return true;
    } catch (error) {
      message(error instanceof Error && !(error instanceof DOMException)
        ? error.message : "导入失败，请检查浏览器存储空间");
      return false;
    } finally {
      setBusy(false);
    }
  }, [message]);
  const localIds = useMemo(() => new Set(local.map(entry => entry.id)), [local]);
  return { entries, localIds, busy, importFiles };
}
