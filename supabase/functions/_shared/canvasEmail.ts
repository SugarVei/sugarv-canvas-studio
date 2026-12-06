export function normalizeCanvasEmail(value: string): string {
  const email = value.trim().toLowerCase();
  const at = email.indexOf("@");
  if (email.length > 254 || at < 1 || at > 64 ||
      /[\s<>,;:"()\\[\]\x00-\x1f\x7f]/u.test(email) || !/^[^@]+@[^@]+\.[^@]+$/u.test(email) ||
      email.endsWith(".invalid")) {
    throw new Error("请输入可以收信的完整邮箱地址。");
  }
  return email;
}

export async function canvasEmailIdentity(value: string): Promise<string> {
  const email = normalizeCanvasEmail(value);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  const hex = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
  return hex + "@canvas-email.sugarv.invalid";
}
