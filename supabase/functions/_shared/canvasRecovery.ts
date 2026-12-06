export async function recoveryDigest(code: string): Promise<string> {
  const canonical = typeof code === "string" ? code.replace(/[ -]/g, "").toLowerCase() : "";
  if (!/^[a-f0-9]{48}$/.test(canonical)) {
    throw new Error("请输入完整的 48 位恢复码。");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
