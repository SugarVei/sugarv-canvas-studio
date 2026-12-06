import { useEffect, useMemo, useRef } from "react";
import { usePreferenceKey } from "./workspaceScope";

const preferenceKey = "sugarv-canvas:lucian-272:package-manager";

function readIndex(key: string) {
  try {
    const value = localStorage.getItem(key);
    if (value && /^[0-3]$/.test(value)) return value;
  } catch {
    // Storage may be disabled in private or embedded browsing.
  }
  return "0";
}

/** The caller enables this only for an active, verified copy of component 272. */
export function usePackageManagerPreference(enabled: boolean) {
  const storageKey = usePreferenceKey(preferenceKey);
  const ref = useRef<HTMLIFrameElement>(null);
  const name = useMemo(() => enabled ? `sugarv-u272-pm:${readIndex(storageKey)}` : undefined, [enabled, storageKey]);

  useEffect(() => {
    if (!enabled) return;
    function save(event: MessageEvent) {
      if (!ref.current || event.source !== ref.current.contentWindow || event.origin !== "null") return;
      const message = event.data;
      if (!message || message.type !== "sugarv-u272-pm" || !Number.isInteger(message.index)) return;
      if (message.index < 0 || message.index > 3) return;
      try {
        localStorage.setItem(storageKey, String(message.index));
      } catch {
        // Selecting a tab still works when the browser disallows persistence.
      }
    }
    window.addEventListener("message", save);
    return () => window.removeEventListener("message", save);
  }, [enabled, storageKey]);

  return { ref, name };
}
