import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ChevronRight, PanelsTopLeft, X } from "lucide-react";
import {
  completeEmailBinding,
  completeEmailReset,
  completeEmailSignup,
  requestEmailCode,
  signInAccount,
  signInLegacyAccount,
  signOutAccount,
} from "./canvasAuth";
import { validatePassword } from "../supabase/functions/_shared/canvasIdentity";
import AccountArt from "./account/AccountArt";
import { CanvasAvatar } from "./account/CanvasAvatar";
import { EmailCodeField, EmailField, LoginSubmit, PasswordField } from "./account/AccountFields";

type Purpose = "signup" | "reset" | "bind";
type Screen = Purpose | "login" | "legacy" | "account";
type Verification = { email: string; resendAt: number };

const titles: Record<Screen, string> = {
  login: "邮箱登录", signup: "创建账户", reset: "找回密码", account: "我的账户",
  legacy: "验证旧账户", bind: "绑定邮箱",
};

function errorText(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (/fetch|network|timeout|load failed|abort/i.test(message)) return "无法连接账号服务，请检查网络后重试。";
  return /[\u4e00-\u9fff]/u.test(message) ? message : "操作未完成，请稍后重试。";
}

type Props = {
  ownerId?: string;
  accountLabel?: string;
  legacyAccount?: boolean;
  sessionIssue?: string;
  onRetrySession?: () => void;
  pendingSave?: boolean;
  save?: () => Promise<boolean>;
  onBackup?: () => void;
  onClose?: () => void;
  avatar?: string | null;
  onChangeAvatar?: () => void;
  avatarLoadFailed?: boolean;
  onReloadAvatar?: () => void;
};

export function AccountDialog({ ownerId, accountLabel, legacyAccount, sessionIssue, onRetrySession,
  pendingSave, save, onBackup, onClose, avatar, onChangeAvatar, avatarLoadFailed, onReloadAvatar }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [screen, setScreen] = useState<Screen>(ownerId ? (legacyAccount ? "bind" : "account") : "login");
  const [email, setEmail] = useState("");
  const [handle, setHandle] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [verification, setVerification] = useState<Verification | null>(null);
  const [now, setNow] = useState(Date.now);
  const [issue, setIssue] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [allowUnsaved, setAllowUnsaved] = useState(false);
  const lock = useRef(false);
  const isVerifying = verification !== null;
  const remaining = verification ? Math.max(0, Math.ceil((verification.resendAt - now) / 1000)) : 0;
  const newPassword = isVerifying && (screen === "signup" || screen === "reset");

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [screen, isVerifying]);

  useEffect(() => {
    if (!verification) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= verification.resendAt) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [verification]);

  const navigate = useCallback((next: Screen) => {
    setIssue(""); setInfo(""); setCode(""); setVerification(null); setAllowUnsaved(false);
    setPassword(""); setConfirmation(""); setScreen(next);
  }, []);

  useEffect(() => {
    // Binding updates the same account in every open tab, without remounting the editor.
    if (screen === "bind" && ownerId && legacyAccount === false) {
      navigate("account");
      setInfo("邮箱已绑定。今后可用此邮箱登录，原有草稿和组件已保留。");
    }
  }, [screen, ownerId, legacyAccount, navigate]);

  async function maySwitchWorkspace() {
    if (!pendingSave || allowUnsaved || await save?.()) return true;
    setAllowUnsaved(true);
    return false;
  }

  async function sendCode(purpose: Purpose) {
    const address = (verification?.email ?? email).trim();
    await requestEmailCode(purpose, address, purpose === "bind" ? password : undefined);
    const time = Date.now();
    setCode(""); setNow(time); setVerification({ email: address, resendAt: time + 60_000 });
  }

  async function resend() {
    if (lock.current || !verification || remaining || (screen !== "signup" && screen !== "reset" && screen !== "bind")) return;
    lock.current = true;
    setBusy(true); setIssue(""); setInfo("");
    try {
      await sendCode(screen);
      setInfo("请查看新邮件，使用最新的验证码。");
    } catch (error) {
      setIssue(errorText(error));
    } finally {
      lock.current = false; setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setIssue(""); setInfo("");
    try {
      if (screen === "login" || screen === "legacy" || screen === "account") {
        if (!(await maySwitchWorkspace())) return;
        if (screen === "account") await signOutAccount();
        else if (screen === "legacy") await signInLegacyAccount(handle.trim(), password);
        else await signInAccount(email.trim(), password);
        return;
      }
      if (!verification) {
        await sendCode(screen);
        return;
      }
      if (code.length !== 6) throw new Error("请输入邮件中的 6 位验证码。");
      if (newPassword) {
        validatePassword(password);
        if (password !== confirmation) throw new Error("两次输入的密码不一致。");
      }
      if (screen === "signup") {
        if (!(await maySwitchWorkspace())) return;
        await completeEmailSignup(verification.email, code, password);
        navigate("login");
        setInfo("邮箱已验证，账户已创建。请使用邮箱和密码登录。");
      } else if (screen === "reset") {
        await completeEmailReset(verification.email, code, password);
        navigate("login");
        setInfo("密码已更新，请使用新密码登录。");
      } else {
        await completeEmailBinding(verification.email, code);
      }
    } catch (error) {
      setIssue(errorText(error));
    } finally {
      lock.current = false; setBusy(false);
    }
  }

  const loggingIn = screen === "login" || screen === "legacy";
  const title = !verification ? titles[screen] : screen === "signup" ? "验证邮箱并创建账户"
    : screen === "reset" ? "设置新密码" : "验证绑定邮箱";
  const sendLabel = screen === "reset" ? "发送重置验证码" : "发送邮箱验证码";
  const action = screen === "account" ? "退出登录" : !verification ? sendLabel
    : screen === "signup" ? "验证并创建账户" : screen === "reset" ? "保存新密码" : "验证并绑定邮箱";
  const back = verification ? screen : screen === "bind" ? "account" : "login";

  const content = (
      <div className="account-layout">
        <AccountArt>
          <section className="account-panel">
            {screen !== "login" && screen !== "account" && (
              <button type="button" className="account-back" disabled={busy} onClick={() => navigate(back)}>
                <ArrowLeft size={15} />{verification ? "修改邮箱" : screen === "bind" ? "返回我的账户" : "返回邮箱登录"}
              </button>
            )}
            {ownerId && <button className="account-close" type="button" aria-label="关闭账户窗口" disabled={busy} onClick={onClose}><X size={19} /></button>}
            <div className="account-stage" key={screen + String(isVerifying)}>
              <div className="account-heading">
                <span className="account-brand"><PanelsTopLeft size={25} strokeWidth={1.9} aria-hidden="true" /> SugarV Canvas</span>
                <h2 id="account-dialog-title" ref={heading} tabIndex={-1}>{title}</h2>
              </div>
              <form onSubmit={submit}>
                <fieldset disabled={busy}>
                  {screen === "account" && <>
                    <button className="account-profile" type="button" onClick={onChangeAvatar} aria-label="更换头像">
                      <CanvasAvatar avatar={avatar ?? null} label={accountLabel ?? ""} />
                      <span><strong>{accountLabel}</strong><small>更换头像</small></span>
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                    {avatarLoadFailed && <p role="status" className="account-avatar-issue">头像未能加载。<button type="button" onClick={onReloadAvatar}>重试</button></p>}
                    <p>画布草稿和导入的组件保存在此账户。</p>
                    {legacyAccount && <button type="button" className="account-binding" onClick={() => navigate("bind")}>
                      <span>绑定真实邮箱</span><ChevronRight size={17} />
                    </button>}
                  </>}
                  {screen === "legacy" && <>
                    <p>使用原用户名和密码验证身份，再绑定自己的邮箱。已有的草稿和组件会保留。</p>
                    <div className="account-field">
                      <label htmlFor="canvas-old-handle">原用户名</label>
                      <input id="canvas-old-handle" required autoComplete="username" autoCapitalize="none" spellCheck={false}
                        name="username" value={handle} onChange={e => setHandle(e.target.value)} placeholder="输入旧账户的用户名" />
                    </div>
                  </>}
                  {!verification && screen === "signup" && <p>使用你能收取邮件的邮箱创建 Canvas 账户。</p>}
                  {!verification && screen === "reset" && <p>输入注册邮箱，接收用于重置密码的验证码。</p>}
                  {!verification && screen === "bind" && <p>为旧账户「{accountLabel}」绑定可收信的邮箱，以后可用邮箱登录和找回密码。</p>}
                  {!verification && screen !== "legacy" && screen !== "account" &&
                    <EmailField value={email} onChange={setEmail} username={screen === "login"} />}
                  {verification && <>
                    <p className="account-mail-notice">
                      {screen === "reset" ? "若此邮箱已注册，请查收我们发往 " : "请查收我们发往 "}
                      <strong>{verification.email}</strong> 的验证码邮件。
                    </p>
                    <EmailCodeField value={code} onChange={setCode} />
                    <button type="button" className="account-resend" disabled={busy || remaining > 0} onClick={() => void resend()}>
                      {remaining ? `${remaining} 秒后可重新发送` : "重新发送验证码"}
                    </button>
                  </>}
                  {(loggingIn || (screen === "bind" && !verification) || newPassword) &&
                    <PasswordField label={newPassword ? (screen === "reset" ? "新密码" : "设置密码")
                      : screen === "bind" || screen === "legacy" ? "原账户密码" : "密码"}
                      isNew={newPassword} value={password} onChange={setPassword} disabled={busy} />}
                  {newPassword && <PasswordField label={screen === "reset" ? "确认新密码" : "确认密码"}
                    isNew value={confirmation} onChange={setConfirmation} disabled={busy} />}
                  {screen === "login" && sessionIssue && <div className="account-error" role="status">
                    {sessionIssue} {onRetrySession && <button type="button" className="account-revalidate" onClick={onRetrySession}>重新验证</button>}
                  </div>}
                  {issue && <p className="account-error" role="alert">{issue}</p>}
                  {info && <p className="account-info" role="status">{info}</p>}
                  {allowUnsaved && <div className="account-unsaved" role="alert">
                    当前草稿未保存。切换空间前可先<button type="button" onClick={onBackup}>下载备份</button>。
                  </div>}
                  {loggingIn ? <LoginSubmit busy={busy} warned={allowUnsaved} disabled={!(screen === "legacy" ? handle : email).trim() || !password}
                    label={screen === "legacy" ? "验证旧账户" : "登录"} />
                    : <button className="account-submit" type="submit" disabled={busy || (isVerifying && code.length !== 6)}>
                        {busy ? "处理中…" : (allowUnsaved ? "仍然" : "") + action}
                      </button>}
                </fieldset>
              </form>
              {screen === "signup" && verification && (
                <button type="button" className="account-legacy-link" disabled={busy} onClick={() => navigate("login")}>
                  这个邮箱已注册？直接登录 <ChevronRight size={14} />
                </button>
              )}
              {screen === "login" && <>
                <div className="account-secondary">
                  <button type="button" disabled={busy} onClick={() => navigate("signup")}>创建账户</button>
                  <button type="button" disabled={busy} onClick={() => navigate("reset")}>忘记密码？</button>
                </div>
                <button type="button" className="account-legacy-link" disabled={busy} onClick={() => navigate("legacy")}>
                  旧用户名账户绑定邮箱 <ChevronRight size={14} />
                </button>
              </>}
            </div>
          </section>
        </AccountArt>
      </div>
  );
  if (!ownerId) return <main className="account-dialog" aria-labelledby="account-dialog-title">{content}</main>;
  return <dialog className="account-dialog" ref={dialog} aria-labelledby="account-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose?.(); }}>{content}</dialog>;
}
