import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ChevronRight, KeyRound, PanelsTopLeft, UserRound, X } from "lucide-react";
import { signInAccount, registerAccount, signOutAccount } from "./canvasAuth";
import { createRecoveryCode, getRecoveryStatus, replaceRecoveryCode, resetAccountPassword } from "./canvasRecovery";
import { normalizeHandle, validatePassword } from "../supabase/functions/_shared/canvasIdentity";
import AccountArt from "./account/AccountArt";
import { LoginSubmit, PasswordField, RecoveryCard } from "./account/AccountFields";

type Screen = "login" | "register" | "register-code" | "forgot" | "account" | "verify" | "replace-code";

const titles: Record<Screen, string> = {
  login: "登录工作台", register: "创建账户", "register-code": "保存恢复码", forgot: "找回密码",
  account: "我的账户", verify: "账户恢复码", "replace-code": "保存新恢复码",
};

function errorText(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : "";
  if (/fetch|network|timeout|load failed|abort/i.test(message)) return "无法连接账号服务，请检查网络后重试。";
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
  const heading = useRef<HTMLHeadingElement>(null);
  const [screen, setScreen] = useState<Screen>(ownerId ? "account" : "login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [recovery, setRecovery] = useState("");
  const [confirmedCode, setConfirmedCode] = useState(false);
  const [hasCode, setHasCode] = useState<boolean | null>(null);
  const [issue, setIssue] = useState(sessionIssue ?? "");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [allowUnsaved, setAllowUnsaved] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [screen]);

  useEffect(() => {
    if (!ownerId) return;
    let active = true;
    getRecoveryStatus().then(value => {
      if (active) setHasCode(current => current ?? value);
    }).catch(() => {
      if (active) setIssue("暂时无法读取恢复码状态，可稍后重试。");
    });
    return () => { active = false; };
  }, [ownerId]);

  function navigate(next: Screen) {
    setIssue(""); setInfo(""); setRecovery(""); setConfirmedCode(false); setAllowUnsaved(false);
    setPassword(""); setConfirmation(""); setScreen(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setIssue(""); setInfo("");
    try {
      if (!ownerId) normalizeHandle(identifier);
      if (screen === "register" || screen === "forgot") validatePassword(password);
      if (screen === "register" || screen === "verify") {
        setRecovery(createRecoveryCode()); setConfirmedCode(false);
        setScreen(screen === "register" ? "register-code" : "replace-code");
        return;
      }
      if (screen === "forgot") {
        if (password !== confirmation) throw new Error("两次输入的新密码不一致。");
        await resetAccountPassword(identifier, recovery.trim(), password);
        navigate("login");
        setInfo("密码已更新，使用过的恢复码已失效。请用新密码登录，再到「我的账户」领取新恢复码。");
        return;
      }
      if ((screen === "register-code" || screen === "replace-code") && !confirmedCode) return;
      if (screen === "replace-code") {
        await replaceRecoveryCode(password, recovery);
        setHasCode(true); navigate("account"); setInfo("新恢复码已启用。");
        return;
      }
      if (pendingSave && !allowUnsaved && !(await save())) {
        setAllowUnsaved(true);
        return;
      }
      if (screen === "account") await signOutAccount();
      else if (screen === "register-code") await registerAccount(identifier, password, recovery);
      else await signInAccount(identifier, password);
    } catch (error) {
      setIssue(errorText(error, "操作未完成，请稍后重试。"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const generating = screen === "register-code" || screen === "replace-code";
  const showHandle = screen === "login" || screen === "register" || screen === "forgot";
  const back = screen === "register-code" ? "register" : screen === "replace-code" ? "verify"
    : screen === "verify" ? "account" : "login";
  const actions = {
    account: "退出登录", register: "下一步", "register-code": "创建账户并登录",
    forgot: "重置密码", verify: "生成新恢复码", "replace-code": "启用新恢复码",
  };
  return (
    <dialog className="account-dialog" ref={dialog} aria-labelledby="account-dialog-title"
      onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
      <div className="account-layout">
        <AccountArt>
          <section className="account-panel">
            {screen !== "login" && screen !== "account" && (
              <button type="button" className="account-back" disabled={busy} onClick={() => navigate(back)}>
                <ArrowLeft size={15} />{back === "login" ? "返回登录" : back === "account" ? "返回我的账户" : "返回上一步"}
              </button>
            )}
            <button className="account-close" type="button" aria-label="关闭账户窗口" disabled={busy} onClick={onClose}><X size={19} /></button>
            <div className="account-stage" key={screen}>
              <div className="account-heading">
                <span className="account-brand"><PanelsTopLeft size={25} strokeWidth={1.9} aria-hidden="true" /> SugarV Canvas</span>
                <h2 id="account-dialog-title" ref={heading} tabIndex={-1}>{titles[screen]}</h2>
              </div>
              <form onSubmit={submit}>
                <fieldset disabled={busy}>
                  {screen === "account" && (
                    <>
                      <div className="account-identity"><UserRound size={19} /><strong>{accountLabel}</strong></div>
                      <p>画布草稿和导入的组件保存在此账户。</p>
                      <button type="button" className="account-manage-code" onClick={() => navigate("verify")}>
                        <KeyRound size={19} /><span>{hasCode === true ? "更换恢复码" : hasCode === false ? "领取恢复码" : "管理恢复码"}</span><ChevronRight size={17} />
                      </button>
                      {hasCode === false && <small>先领取恢复码，忘记密码时可用它找回账户。</small>}
                    </>
                  )}
                  {screen === "forgot" && <p>使用此前保存的恢复码，为你的 Canvas 账户设置新密码。</p>}
                  {screen === "verify" && <p>启用新恢复码时需要核验当前密码。新码生效后，原恢复码会失效。</p>}
                  {generating && <>
                    <p>请离线保存这张恢复码。它只显示一次，持有它的人可以重置你的密码。</p>
                    <RecoveryCard code={recovery} handle={accountLabel && ownerId ? accountLabel : identifier.trim()}
                      confirmed={confirmedCode} onConfirm={setConfirmedCode} />
                  </>}
                  {showHandle && (
                    <div className="account-field">
                      <label htmlFor="canvas-handle">用户名</label>
                      <input id="canvas-handle" required autoComplete="username" autoCapitalize="none" spellCheck={false}
                        name="username" value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder="输入用户名"
                        aria-describedby={screen === "register" ? "canvas-handle-hint" : undefined} />
                      {screen === "register" && <small id="canvas-handle-hint">3–24 个字符，可用中英文、数字、下划线或短横线。</small>}
                    </div>
                  )}
                  {screen === "forgot" && (
                    <div className="account-field">
                      <label htmlFor="canvas-recovery">恢复码</label>
                      <input id="canvas-recovery" required autoComplete="off" autoCapitalize="none" spellCheck={false}
                        name="recovery-code" value={recovery} onChange={e => setRecovery(e.target.value)} placeholder="输入或粘贴已保存的恢复码" />
                    </div>
                  )}
                  {(showHandle || screen === "verify") &&
                    <PasswordField label={screen === "forgot" ? "新密码" : screen === "verify" ? "当前密码" : "密码"}
                      isNew={screen === "register" || screen === "forgot"} value={password} onChange={setPassword} disabled={busy} />}
                  {screen === "forgot" && <PasswordField label="确认新密码" isNew value={confirmation} onChange={setConfirmation} disabled={busy} />}
                  {issue && <p className="account-error" role="alert">{issue}</p>}
                  {info && <p className="account-info" role="status">{info}</p>}
                  {allowUnsaved && <div className="account-unsaved" role="alert">
                    当前草稿未保存。切换空间前可先<button type="button" onClick={onBackup}>下载备份</button>。
                  </div>}
                  {screen === "login" ? <LoginSubmit busy={busy} warned={allowUnsaved} disabled={!identifier.trim() || !password} />
                    : <button className="account-submit" type="submit" disabled={busy || (generating && !confirmedCode)}>
                        {busy ? "处理中…" : (allowUnsaved ? "仍然" : "") + actions[screen]}
                      </button>}
                </fieldset>
              </form>
              {screen === "login" && <>
                <div className="account-secondary">
                  <button type="button" disabled={busy} onClick={() => navigate("register")}>创建账户</button>
                  <button type="button" disabled={busy} onClick={() => navigate("forgot")}>忘记密码？</button>
                </div>
                <div className="account-guest"><span>访客草稿仅保存在此浏览器。</span>
                  <button type="button" disabled={busy} onClick={onClose}>继续以访客试用</button>
                </div>
              </>}
            </div>
          </section>
        </AccountArt>
      </div>
    </dialog>
  );
}
