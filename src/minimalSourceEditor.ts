type MinimalEditorOptions = {
  code: string;
  editable: boolean;
  onSave?: (nextCode: string) => void;
};

type SaveMessage = {
  type?: unknown;
  token?: unknown;
  html?: unknown;
};

const activeHandlers = new Map<string, (nextCode: string) => void>();
let listenerAttached = false;

function ensureMessageListener() {
  if (listenerAttached) return;
  listenerAttached = true;
  window.addEventListener("message", (event) => {
    if (
      window.location.origin !== "null" &&
      event.origin !== window.location.origin
    ) {
      return;
    }
    const payload = event.data as SaveMessage | null;
    if (
      !payload ||
      payload.type !== "sugarv:source-save" ||
      typeof payload.token !== "string" ||
      typeof payload.html !== "string"
    ) {
      return;
    }
    const handler = activeHandlers.get(payload.token);
    handler?.(payload.html);
  });
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function buildMinimalEditorDocument(options: {
  code: string;
  editable: boolean;
  token: string;
  openerOrigin: string;
}): string {
  const initialJson = safeInlineJson(options.code);
  const tokenJson = safeInlineJson(options.token);
  const originJson = safeInlineJson(options.openerOrigin);
  const editableJson = options.editable ? "true" : "false";

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title> </title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    background: #faf9f5;
    color: #1f1e1d;
    overflow: hidden;
  }
  .editor-wrap {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
  }
  #code {
    width: 100%;
    max-width: 980px;
    height: 100%;
    border: 0;
    outline: 0;
    resize: none;
    background: transparent;
    color: #1f1e1d;
    padding: 48px clamp(24px, 6vw, 68px) 64px;
    font-family: "JetBrains Mono", "SFMono-Regular", Consolas, ui-monospace, monospace;
    font-size: 13.5px;
    line-height: 1.72;
    tab-size: 2;
    white-space: pre;
    overflow: auto;
    scrollbar-width: thin;
    scrollbar-color: rgba(31, 30, 29, 0.16) transparent;
  }
  #code::selection {
    background: rgba(201, 100, 66, 0.18);
  }
  .actions {
    position: fixed;
    top: 18px;
    right: 20px;
    display: flex;
    align-items: center;
    gap: 8px;
    z-index: 10;
  }
  .icon-btn {
    width: 34px;
    height: 34px;
    border-radius: 999px;
    border: 1px solid rgba(31, 30, 29, 0.12);
    background: rgba(255, 254, 251, 0.86);
    backdrop-filter: blur(10px);
    color: rgba(31, 30, 29, 0.62);
    display: grid;
    place-items: center;
    padding: 0;
    cursor: pointer;
    transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease, transform 0.14s ease;
  }
  .icon-btn:hover {
    border-color: rgba(31, 30, 29, 0.28);
    color: #1f1e1d;
    background: #fffefb;
    transform: translateY(-1px);
  }
  .icon-btn.is-dirty {
    border-color: #c96442;
    color: #c96442;
  }
  .icon-btn.is-done {
    border-color: #4f7b58;
    color: #4f7b58;
  }
</style>
</head>
<body>
  <div class="editor-wrap">
    <textarea id="code" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off"></textarea>
  </div>
  <div class="actions">
    ${
      options.editable
        ? `<button type="button" id="saveBtn" class="icon-btn" aria-label="保存">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
        <polyline points="17 21 17 13 7 13 7 21"/>
        <polyline points="7 3 7 8 15 8"/>
      </svg>
    </button>`
        : ""
    }
    <button type="button" id="copyBtn" class="icon-btn" aria-label="复制">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/>
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
      </svg>
    </button>
  </div>
<script>
  const initialCode = ${initialJson};
  const token = ${tokenJson};
  const openerOrigin = ${originJson};
  const editable = ${editableJson};
  const editor = document.getElementById("code");
  const copyBtn = document.getElementById("copyBtn");
  const saveBtn = document.getElementById("saveBtn");

  const copyIcon = copyBtn.innerHTML;
  const checkIcon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  const saveIcon = saveBtn ? saveBtn.innerHTML : "";

  editor.value = initialCode;
  if (!editable) editor.readOnly = true;

  let baseline = initialCode;
  let copyTimer = 0;
  let saveTimer = 0;

  function syncDirty() {
    if (!saveBtn) return;
    saveBtn.classList.toggle("is-dirty", editor.value !== baseline);
  }

  function flashButton(btn, originalHtml, timerRef) {
    btn.innerHTML = checkIcon;
    btn.classList.add("is-done");
    clearTimeout(timerRef);
    return setTimeout(() => {
      btn.innerHTML = originalHtml;
      btn.classList.remove("is-done");
    }, 1200);
  }

  function saveToCanvas() {
    if (!editable || !window.opener || window.opener.closed) return;
    window.opener.postMessage({ type: "sugarv:source-save", token, html: editor.value }, openerOrigin);
    baseline = editor.value;
    syncDirty();
    if (saveBtn) saveTimer = flashButton(saveBtn, saveIcon, saveTimer);
  }

  editor.addEventListener("input", syncDirty);

  editor.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveToCanvas();
      return;
    }
    if (editable && e.key === "Tab") {
      e.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.value = editor.value.slice(0, start) + "  " + editor.value.slice(end);
      editor.selectionStart = editor.selectionEnd = start + 2;
      syncDirty();
    }
  });

  if (saveBtn) saveBtn.addEventListener("click", saveToCanvas);

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(editor.value);
      copyTimer = flashButton(copyBtn, copyIcon, copyTimer);
    } catch {}
  });
</script>
</body>
</html>`;
}

export function openMinimalSourceEditor(options: MinimalEditorOptions): boolean {
  ensureMessageListener();
  const token =
    crypto.randomUUID?.() ??
    `src-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  if (options.onSave) {
    activeHandlers.set(token, options.onSave);
  }

  const popup = window.open("", "_blank");
  if (!popup) {
    activeHandlers.delete(token);
    return false;
  }

  const openerOrigin =
    window.location.origin === "null" ? "*" : window.location.origin;
  const html = buildMinimalEditorDocument({
    code: options.code,
    editable: options.editable,
    token,
    openerOrigin,
  });

  try {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.addEventListener("beforeunload", () => {
      activeHandlers.delete(token);
    });
    popup.focus();
    return true;
  } catch {
    activeHandlers.delete(token);
    return false;
  }
}
