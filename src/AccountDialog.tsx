import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, LogOut, UserRound, X } from "lucide-react";
import { signInAccount, registerAccount, signOutAccount } from "./canvasAuth";
import { normalizeHandle, validatePassword } from "../supabase/functions/_shared/canvasIdentity";

function errorText(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : "";
  if (/fetch|network|timeout|load failed|abort/i.test(message)) return "无法连接账号服务，请检查网络后重试。";
  if (/invalid login|invalid.credentials/i.test(message)) return "用户名或密码不正确。";
  if (/already|exists|duplicate/i.test(message)) return "此用户名已被使用，请换一个或直接登录。";
  if (/rate limit|too many/i.test(message)) return "尝试次数过多，请稍后再试。";
  return /[\u4e00-\u9fff]/u.test(message) ? message : fallback;
}

type Props = {
  ownerId?: string;
  accountLabel?: string;
  sessionIssue?: string;
  pendingSave: boolean;
  save: () => Promise<boolean>;
  onBackup: () => void;
  onClose: () => void;
};

export function AccountDialog({ ownerId, accountLabel, sessionIssue, pendingSave, save, onBackup, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [register, setRegister] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState(sessionIssue ?? "");
  const [acknowledgeUnsaved, setAcknowledgeUnsaved] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setIssue("");
    setBusy(true);
    try {
      if (!ownerId) {
        normalizeHandle(identifier);
        if (register) validatePassword(password);
      }
      if (pendingSave && !acknowledgeUnsaved && !(await save())) {
        setAcknowledgeUnsaved(true);
        return;
      }
      if (ownerId) await signOutAccount();
      else if (register) await registerAccount(identifier, password);
      else await signInAccount(identifier, password);
      // The session listener mounts the destination workspace and closes this dialog.
    } catch (error) {
      setIssue(errorText(error, ownerId ? "退出失败，请重试。" : "账号服务暂时不可用，请稍后重试。"));
    } finally {
      setBusy(false);
    }
  }

  const action = ownerId ? "退出登录" : register ? "创建账户" : "登录";
  const title = ownerId ? "我的账户" : register ? "创建账户" : "登录工作台";
  return (
    <dialog
      className="account-dialog"
      ref={dialog}
      aria-labelledby="account-dialog-title"
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
    >
      <div className="account-heading">
        <h2 id="account-dialog-title">{title}</h2>
        <button className="account-close" type="button" aria-label="关闭账户窗口" disabled={busy} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <form onSubmit={submit}>
        {ownerId ? (
          <>
            <div className="account-identity"><UserRound size={18} /><strong>{accountLabel}</strong></div>
            <p>画布草稿和导入的组件保存在此账户。退出后将回到本机的访客空间。</p>
          </>
        ) : (
          <>
            <p>登录后，画布草稿和导入的组件会保存到你的云端工作空间。</p>
            <label className="account-field">
              用户名
              <input required autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false}
                name="username" value={identifier} disabled={busy} onChange={(e) => setIdentifier(e.target.value)}
                aria-describedby={register ? "account-handle-hint" : undefined} />
            </label>
            {register && <small id="account-handle-hint">3–24 个字符，可用中英文、数字、下划线或短横线。</small>}
            <label className="account-field">
              密码
              <input required type="password" autoComplete={register ? "new-password" : "current-password"}
                name="password" value={password} disabled={busy} onChange={(e) => setPassword(e.target.value)}
                aria-describedby={register ? "account-password-hint" : undefined} />
            </label>
            {register && <small id="account-password-hint">至少 8 个字符。</small>}
          </>
        )}
        {issue && <p className="account-error" role="alert">{issue}</p>}
        {acknowledgeUnsaved && (
          <div className="account-unsaved" role="alert">
            当前草稿未保存。切换空间前可先<button type="button" onClick={onBackup}>下载备份</button>。
          </div>
        )}
        <button className="account-submit" type="submit" disabled={busy}>
          {busy ? <LoaderCircle size={15} className="spin" /> : ownerId && <LogOut size={15} />}
          {acknowledgeUnsaved ? "仍然" : ""}{action}
        </button>
      </form>
      {!ownerId && (
        <>
          <button type="button" className="account-switch" disabled={busy} onClick={() => {
            setRegister(!register); setPassword(""); setIssue(""); setAcknowledgeUnsaved(false);
          }}>
            {register ? "已有账户，去登录" : "还没有账户？注册"}
          </button>
          <div className="account-guest">
            <span>访客草稿仅保存在此浏览器。</span>
            <button type="button" disabled={busy} onClick={onClose}>继续以访客试用</button>
          </div>
        </>
      )}
    </dialog>
  );
}
