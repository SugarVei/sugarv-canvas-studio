import { useCallback, useEffect, useRef, useState } from "react";
import { loadAccountAvatar, saveAccountAvatar } from "../avatarStorage";

export function useAccountAvatar(ownerId: string) {
  const [avatar, setAvatar] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const pendingRead = useRef<AbortController | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  const reload = useCallback(async () => {
    pendingRead.current?.abort();
    const controller = new AbortController();
    pendingRead.current = controller;
    try {
      const current = await loadAccountAvatar(ownerId, controller.signal);
      if (!controller.signal.aborted) {
        setAvatar(current);
        setLoadFailed(false);
      }
    } catch {
      if (!controller.signal.aborted) setLoadFailed(true);
    }
  }, [ownerId]);

  useEffect(() => {
    void reload();
    const onVisible = () => { if (!document.hidden) void reload(); };
    document.addEventListener("visibilitychange", onVisible);
    const updates = typeof BroadcastChannel === "function"
      ? new BroadcastChannel("sugarv-canvas:avatar:" + ownerId) : null;
    channel.current = updates;
    if (updates) updates.onmessage = () => { void reload(); };
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      pendingRead.current?.abort();
      updates?.close();
      channel.current = null;
    };
  }, [ownerId, reload]);

  const save = async (value: string) => {
    await saveAccountAvatar(ownerId, value);
    pendingRead.current?.abort();
    setLoadFailed(false);
    setAvatar(value);
    channel.current?.postMessage("updated");
  };

  return { avatar, loadFailed, reload, save };
}
