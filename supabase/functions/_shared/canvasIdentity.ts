export function normalizeHandle(value: string) {
  const handle = value.normalize("NFKC").trim().toLowerCase();
  if (!/^[a-z0-9_\-\p{Script=Han}]{3,24}$/u.test(handle)) {
    throw new Error("用户名需为 3–24 个字符，可使用中文、英文字母、数字、下划线和短横线。");
  }
  return handle;
}

export function validatePassword(password: string) {
  if (Array.from(password).length < 8 || new TextEncoder().encode(password).length > 72) {
    throw new Error("密码至少需要 8 个字符，按 UTF-8 编码最多 72 字节。");
  }
}

// Supabase Auth identifies a password account by email. This reserved, non-mail
// domain is used exclusively for Canvas handles and is never a delivery address.
export async function handleIdentity(handle: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizeHandle(handle)));
  const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  return hex + "@canvas.sugarv.invalid";
}
