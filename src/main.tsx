import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Session } from "@supabase/supabase-js";
import { App } from "./App";
import { authClient } from "./canvasAuth";
import { WorkspaceOwnerContext } from "./workspaceScope";
import "./account.css";

function CanvasWorkspace() {
  const [identity, setIdentity] = useState<{ session: Session | null; issue?: string } | null>(null);
  useEffect(() => {
    let active = true;
    let changed = false;
    const { data } = authClient.auth.onAuthStateChange((event, session) => {
      if (!active || (changed && event === "INITIAL_SESSION")) return;
      if (event !== "INITIAL_SESSION") changed = true;
      setIdentity({ session });
    });
    // The session can change in a different tab while the initial read is pending.
    const restoreFailed = () => {
      if (active && !changed) setIdentity({
        session: null,
        issue: "暂时无法恢复登录，请检查网络后重新登录。",
      });
    };
    authClient.auth.getSession().then(({ data, error }) => {
      if (error) return restoreFailed();
      if (active && !changed) setIdentity({ session: data.session });
    }).catch(restoreFailed);
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  if (!identity) return <main className="account-opening" role="status">正在打开工作台…</main>;
  const user = identity.session?.user;
  const owner = user?.app_metadata.canvas_account === true ? user : undefined;
  const handle = owner?.app_metadata.canvas_handle;
  const email = owner?.app_metadata.canvas_email;
  const legacyAccount = !!owner && typeof email !== "string";
  return (
    <WorkspaceOwnerContext.Provider value={owner?.id}>
      <App
        key={owner?.id ?? "guest"}
        ownerId={owner?.id}
        accountLabel={typeof email === "string" ? email : typeof handle === "string" && handle.trim() ? handle : "我的账户"}
        legacyAccount={legacyAccount}
        sessionIssue={identity.issue}
      />
    </WorkspaceOwnerContext.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<CanvasWorkspace />);
