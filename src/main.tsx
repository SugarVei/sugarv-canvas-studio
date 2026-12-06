import { useEffect, useRef, type SyntheticEvent } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AccountDialog } from "./AccountDialog";
import { signOutAccount } from "./canvasAuth";
import { useWorkspaceGate } from "./useWorkspaceGate";
import { WorkspaceOwnerContext } from "./workspaceScope";
import "./account.css";

function SessionCover({ issue, retry }: { issue?: string; retry: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  // The editor also has document-level shortcuts and drag handlers. Keep events
  // from reaching them while its state is held for the current account.
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  return (
    <dialog ref={dialog} className="account-dialog" aria-label="验证登录状态"
      onCancel={event => event.preventDefault()}
      onKeyDown={stop} onKeyUp={stop} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop}>
      <main className="account-opening">
        <p role="status">{issue || "正在验证登录状态…"}</p>
        {issue && <div>
          <button type="button" className="account-retry" onClick={retry}>重新验证</button>
          <button type="button" onClick={() => { void signOutAccount().catch(retry); }}>退出账户</button>
        </div>}
      </main>
    </dialog>
  );
}

function CanvasWorkspace() {
  const { profile, locked, issue, retry } = useWorkspaceGate();
  if (!profile) return locked
    ? <main className="account-opening" role="status">正在验证登录状态…</main>
    : <AccountDialog sessionIssue={issue} onRetrySession={issue ? retry : undefined} />;

  return <>
    <div hidden={locked} inert={locked} style={{ display: locked ? "none" : "contents" }}>
      <WorkspaceOwnerContext.Provider value={profile.id}>
        <App key={profile.id} ownerId={profile.id} accountLabel={profile.email || profile.handle || "我的账户"}
          legacyAccount={!profile.email} />
      </WorkspaceOwnerContext.Provider>
    </div>
    {locked && <SessionCover issue={issue} retry={retry} />}
  </>;
}

createRoot(document.getElementById("root")!).render(<CanvasWorkspace />);
