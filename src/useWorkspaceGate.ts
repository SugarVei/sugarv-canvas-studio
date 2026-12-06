import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Session } from "@supabase/supabase-js";
import {
  authClient, authStorageKey, verifyWorkspaceSession, workspaceConnectionIssue, type WorkspaceIdentity,
} from "./canvasAuth";

type Gate = { profile: WorkspaceIdentity | null; locked: boolean; issue?: string };

const offlineMessage = "暂时无法验证账户。请检查网络连接后重试。";
const endedMessage = "当前登录已失效，请重新登录。";

export function useWorkspaceGate() {
  const [gate, setGate] = useState<Gate>({ profile: null, locked: true });
  const recheck = useRef<() => void>(() => {});
  const retry = useCallback(() => recheck.current(), []);

  useEffect(() => {
    let profile: WorkspaceIdentity | null = null;
    let token: string | null = null;
    let pending: AbortController | null = null;
    let active = true;

    function cancel() {
      pending?.abort();
      pending = null;
    }
    function signedOut(issue?: string) {
      cancel();
      profile = null;
      token = null;
      setGate({ profile: null, locked: false, issue });
    }
    function cover() {
      if (profile) setGate({ profile, locked: true });
    }
    function unavailable() {
      cancel();
      setGate({ profile, locked: !!profile, issue: offlineMessage });
    }
    function matchAccount(id: string | undefined) {
      if (profile && profile.id !== id) signedOut();
    }
    async function inspect(lock: boolean, known?: Session | null) {
      if (!active) return;
      cancel();
      if (known !== undefined) {
        if (!known) return signedOut();
        matchAccount(known.user?.id);
        if (token !== known.access_token) lock = true;
      }
      if (lock) cover();
      if (!navigator.onLine) return unavailable();
      if (document.visibilityState === "hidden") return;
      const request = new AbortController();
      pending = request;
      const timeout = window.setTimeout(() => { if (pending === request) unavailable(); }, 10_000);
      try {
        // Cross-tab Auth notifications can arrive after a newer storage change.
        // Use the currently persisted session for the proof, not the event payload.
        const { data, error } = await authClient.auth.getSession();
        if (request.signal.aborted) return;
        if (error) throw error;
        const session = data.session;
        if (!session) return signedOut();
        if (!session.user?.id || !session.access_token) return signedOut(endedMessage);
        if (profile && profile.id !== session.user.id) {
          profile = null;
          token = null;
          setGate({ profile: null, locked: true });
        } else if (token !== session.access_token) cover();

        const owner = await verifyWorkspaceSession(session.access_token, request.signal);
        if (request.signal.aborted) return;
        if (!owner || owner.id !== session.user.id) return signedOut(endedMessage);
        profile = owner;
        token = session.access_token;
        setGate({ profile, locked: false });
      } catch {
        if (!request.signal.aborted) unavailable();
      } finally {
        window.clearTimeout(timeout);
        if (pending === request) pending = null;
      }
    }

    const inspectNow = () => { void inspect(true); };
    const suspend = () => {
      cancel();
      // Conceal the workbench before the browser takes its back/forward cache snapshot.
      flushSync(cover);
    };
    const visibility = () => { if (document.hidden) suspend(); else inspectNow(); };
    const storage = (event: StorageEvent) => {
      if (event.key !== authStorageKey && event.key !== null) return;
      if (event.newValue === null) return signedOut();
      try { matchAccount(JSON.parse(event.newValue).user?.id); } catch { signedOut(); }
      inspectNow();
    };

    recheck.current = inspectNow;
    let receivedChange = false;
    const { data } = authClient.auth.onAuthStateChange((event, session) => {
      if (!active || (event === "INITIAL_SESSION" && receivedChange)) return;
      if (event !== "INITIAL_SESSION") receivedChange = true;
      if (event === "SIGNED_OUT") signedOut();
      else void inspect(false, session);
    });
    inspectNow();
    const poll = window.setInterval(() => {
      if (profile && !document.hidden && !pending) void inspect(false);
    }, 15_000);
    window.addEventListener("online", inspectNow);
    window.addEventListener("offline", unavailable);
    window.addEventListener("focus", inspectNow);
    window.addEventListener("storage", storage);
    window.addEventListener("pageshow", inspectNow);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("popstate", inspectNow);
    window.addEventListener(workspaceConnectionIssue, inspectNow);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      cancel();
      data.subscription.unsubscribe();
      window.clearInterval(poll);
      window.removeEventListener("online", inspectNow);
      window.removeEventListener("offline", unavailable);
      window.removeEventListener("focus", inspectNow);
      window.removeEventListener("storage", storage);
      window.removeEventListener("pageshow", inspectNow);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("popstate", inspectNow);
      window.removeEventListener(workspaceConnectionIssue, inspectNow);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  return { ...gate, retry };
}
