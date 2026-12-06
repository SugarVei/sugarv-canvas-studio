import { useId, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { UserRound, X } from "lucide-react";
import { prepareAvatarUpload } from "../avatarStorage";
import "./CanvasAvatar.css";

const presetAssets = import.meta.glob<string>("./avatarPresets/avatar-*.png", {
  eager: true, query: "?url", import: "default",
});
const presets = Array.from({ length: 35 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0");
  return { value: "preset:" + number, src: presetAssets[`./avatarPresets/avatar-${number}.png`] };
});

function avatarSrc(value: string | null): string | undefined {
  if (value?.startsWith("data:image/webp;base64,")) return value;
  return presets.find(preset => preset.value === value)?.src;
}

export function CanvasAvatar({ avatar, label }: { avatar: string | null; label: string }) {
  const source = avatarSrc(avatar);
  const [failedSource, setFailedSource] = useState<string>();
  return (
    <span className="canvas-avatar" role="img" aria-label={label}>
      {source && source !== failedSource
        ? <img src={source} alt="" onError={() => setFailedSource(source)} />
        : <UserRound aria-hidden="true" />}
    </span>
  );
}

type PickerProps = {
  currentAvatar: string | null;
  onSave: (value: string) => Promise<void>;
  onClose: () => void;
};

export function CanvasAvatarPicker({ currentAvatar, onSave, onClose }: PickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const readVersion = useRef(0);
  const saveLock = useRef(false);
  const titleId = useId();
  const [selected, setSelected] = useState(currentAvatar);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const uploaded = selected?.startsWith("data:image/webp;base64,") ? selected : null;

  useLayoutEffect(() => {
    const node = dialog.current;
    const trigger = document.activeElement;
    node?.showModal();
    return () => {
      readVersion.current++;
      node?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || saveLock.current) return;
    const version = ++readVersion.current;
    setReading(true);
    setError("");
    try {
      const data = await prepareAvatarUpload(file);
      if (version === readVersion.current) setSelected(data);
    } catch (cause) {
      if (version === readVersion.current) {
        setError(cause instanceof Error && /[\u4e00-\u9fff]/u.test(cause.message)
          ? cause.message : "图片读取失败，请选择其他图片。");
      }
    } finally {
      if (version === readVersion.current) setReading(false);
    }
  }

  function selectPreset(value: string) {
    readVersion.current++;
    setReading(false);
    setError("");
    setSelected(value);
  }

  async function confirm() {
    if (!selected || reading || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave(selected);
      if (dialog.current?.open) onClose();
    } catch {
      if (dialog.current?.open) setError("头像保存失败，请检查网络后重试。");
    } finally {
      saveLock.current = false;
      if (dialog.current?.open) setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="canvas-avatar-picker-backdrop" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!saveLock.current) onClose(); }}
      onPointerDown={event => { if (event.target === event.currentTarget && !saveLock.current) onClose(); }}>
      <section className="canvas-avatar-picker">
        <header className="canvas-avatar-picker__header">
          <div><h2 id={titleId}>更换头像</h2><p>选择一张喜欢的图片作为个人头像</p></div>
          <button type="button" className="canvas-avatar-picker__close" autoFocus
            onClick={onClose} aria-label="关闭头像选择窗口" disabled={saving}><X size={19} /></button>
        </header>
        <div className="canvas-avatar-picker__content">
          <input ref={fileInput} type="file" accept="image/*" onChange={readFile} hidden aria-label="选择头像图片" />
          <button type="button" disabled={saving} onClick={() => fileInput.current?.click()}
            className={"canvas-avatar-picker__upload" + (uploaded ? " is-selected" : "")}>
            {uploaded ? <img className="canvas-avatar-picker__upload-preview" src={uploaded} alt="上传头像预览" />
              : <span className="canvas-avatar-picker__upload-icon" aria-hidden="true">↑</span>}
            <span className="canvas-avatar-picker__upload-copy">
              <strong>{reading ? "正在读取图片…" : uploaded ? "已选择图片，点击重新选择" : "上传自己的图片"}</strong>
              <small>支持 JPG、PNG 等图片，最大 8 MB</small>
            </span>
          </button>
          <div className="canvas-avatar-picker__section-heading"><h3>选择一个可爱头像</h3><span>共 35 款</span></div>
          <div className="canvas-avatar-picker__grid" role="radiogroup" aria-label="预设头像">
            {presets.map((preset, index) => (
              <label key={preset.value}
                className={"canvas-avatar-picker__candidate" + (selected === preset.value ? " is-selected" : "")}>
                <input type="radio" name={titleId + "-presets"} value={preset.value} checked={selected === preset.value}
                  disabled={saving} aria-label={`预设头像 ${index + 1}`} onChange={() => selectPreset(preset.value)} />
                <img src={preset.src} alt="" loading="lazy" />
                {selected === preset.value && <span className="canvas-avatar-picker__check" aria-hidden="true">✓</span>}
              </label>
            ))}
          </div>
        </div>
        {error && <p className="canvas-avatar-picker__error" role="alert">{error}</p>}
        <footer className="canvas-avatar-picker__footer">
          <button type="button" className="canvas-avatar-picker__cancel" onClick={onClose} disabled={saving}>取消</button>
          <button type="button" className="canvas-avatar-picker__confirm" onClick={confirm}
            disabled={!selected || selected === currentAvatar || saving || reading}>{saving ? "保存中…" : "使用此头像"}</button>
        </footer>
      </section>
    </dialog>
  );
}
