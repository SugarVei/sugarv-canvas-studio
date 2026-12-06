import { useId, useRef, useState, type CSSProperties } from "react";
import { ChevronsRight, Eye, EyeOff } from "lucide-react";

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

export function EmailField({ value, onChange, username = false }: {
  value: string; onChange: (value: string) => void; username?: boolean;
}) {
  const id = useId();
  return <div className="account-field">
    <label htmlFor={id}>邮箱</label>
    <input id={id} type="email" name="email" required inputMode="email" autoCapitalize="none"
      spellCheck={false} autoComplete={username ? "username" : "email"} placeholder="you@example.com"
      value={value} onChange={e => onChange(e.target.value)} />
  </div>;
}

export function EmailCodeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const [cursor, setCursor] = useState(0);
  return <div className="account-field">
    <label htmlFor={id}>邮箱验证码</label>
    <div className="account-otp">
      <div className="account-otp-boxes" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => <span key={i} data-current={i === cursor}>{value[i]}</span>)}
      </div>
      <input id={id} name="email-code" type="text" required inputMode="numeric" pattern="[0-9]{6}"
        autoComplete="one-time-code" spellCheck={false} aria-describedby={id + "-hint"} value={value}
        onSelect={e => setCursor(Math.min(5, e.currentTarget.selectionStart ?? value.length))}
        onClick={e => {
          if (!e.detail) return;
          const input = e.currentTarget;
          const rect = input.getBoundingClientRect();
          const cell = Math.floor(6 * (e.clientX - rect.left) / rect.width);
          const at = Math.max(0, Math.min(cell, 5, value.length));
          input.setSelectionRange(at, Math.min(at + 1, value.length));
        }}
        onChange={e => onChange(e.target.value.normalize("NFKC").replace(/\D/g, "").slice(0, 6))} />
    </div>
    <small id={id + "-hint"}>6 位数字，10 分钟内有效。</small>
  </div>;
}
export function LoginSubmit({ busy, warned, disabled, label }: { busy: boolean; warned: boolean; disabled: boolean; label: string }) {
  const origin = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const [progress, setProgress] = useState(0);
  return <button type="submit" className="account-slide" disabled={disabled || busy} aria-label={(warned ? "仍然" : "") + label}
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
    <span>{busy ? "正在验证…" : (warned ? "仍然" : "点击或向右滑动") + label}</span>
  </button>;
}
