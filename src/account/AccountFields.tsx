import { useId, useRef, useState, type CSSProperties } from "react";
import { Check, ChevronsRight, Copy, Download, Eye, EyeOff } from "lucide-react";

export function PasswordField({ label, value, onChange, isNew = false, disabled }: {
  label: string; value: string; onChange: (value: string) => void; isNew?: boolean; disabled: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return <div className="account-field">
    <label htmlFor={id}>{label}</label>
    <div className="account-password">
      <input id={id} required type={visible ? "text" : "password"} value={value} disabled={disabled}
        autoComplete={isNew ? "new-password" : "current-password"} onChange={e => onChange(e.target.value)}
        placeholder={isNew ? "至少 8 个字符" : "输入账号密码"} />
      <button type="button" aria-label={visible ? `隐藏${label}` : `显示${label}`} aria-pressed={visible}
        onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
    </div>
  </div>;
}

export function RecoveryCard({ code, handle, confirmed, onConfirm }: {
  code: string; handle: string; confirmed: boolean; onConfirm: (value: boolean) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [copyStatus, setCopyStatus] = useState<"copied" | "manual" | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus("copied");
    } catch {
      input.current?.focus();
      input.current?.select();
      setCopyStatus("manual");
    }
  }
  function download() {
    const text = `SugarV Canvas\n用户名：${handle}\n恢复码：${code}\n妥善保存。任何持有此码的人都可以重置该账户的密码。\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "SugarV-Canvas-恢复码.txt";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return <>
    <div className="account-code-card">
      <label htmlFor="account-generated-code">你的新恢复码</label>
      <textarea id="account-generated-code" ref={input} readOnly rows={3} spellCheck={false}
        value={code} onFocus={e => e.target.select()} />
      <div className="account-code-actions">
        <button type="button" onClick={() => void copy()}>{copyStatus === "copied" ? <Check /> : <Copy />}
          {copyStatus === "copied" ? "已复制" : "复制恢复码"}</button>
        <button type="button" onClick={download}><Download />下载文本</button>
      </div>
      {copyStatus === "manual" && <small role="status">恢复码已选中，请使用系统复制功能。</small>}
    </div>
    <label className="account-confirm-code">
      <input type="checkbox" required checked={confirmed} onChange={e => onConfirm(e.target.checked)} />
      我已将恢复码保存到安全的地方
    </label>
  </>;
}

export function LoginSubmit({ busy, warned, disabled }: { busy: boolean; warned: boolean; disabled: boolean }) {
  const origin = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const [progress, setProgress] = useState(0);
  return <button type="submit" className="account-slide" disabled={disabled || busy} aria-label={warned ? "仍然登录" : "登录"}
    style={{ "--progress": progress } as CSSProperties}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return;
      origin.current = e.clientX;
      suppressClick.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e => {
      if (origin.current !== null) setProgress(Math.max(0, Math.min(1,
        (e.clientX - origin.current) / (e.currentTarget.clientWidth - 60))));
    }}
    onPointerUp={e => {
      if (origin.current !== null) {
        const distance = e.clientX - origin.current;
        suppressClick.current = Math.abs(distance) > 8 && distance < (e.currentTarget.clientWidth - 60) * .8;
      }
      origin.current = null; setProgress(0);
    }}
    onPointerCancel={() => { origin.current = null; suppressClick.current = false; setProgress(0); }}
    onClick={e => {
      if (e.detail && suppressClick.current) e.preventDefault();
      suppressClick.current = false;
    }}>
    <span className="account-slide-thumb" aria-hidden="true"><ChevronsRight size={22} /></span>
    <span>{busy ? "正在登录…" : warned ? "仍然登录" : "点击或向右滑动登录"}</span>
  </button>;
}
