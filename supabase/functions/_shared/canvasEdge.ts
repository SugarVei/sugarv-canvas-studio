import { handleIdentity } from "./canvasIdentity.ts";

export const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function reply(status: number, data: object) {
  return new Response(JSON.stringify(data), { status, headers });
}

export async function readRequest(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "请使用账号表单。");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, "请求资料不完整。");
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        throw new RequestError(413, "提交的资料过长。");
      }
      text += decoder.decode(value, { stream: true });
    }
    const parsed = JSON.parse(text + decoder.decode());
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch (error) {
    if (error instanceof RequestError) throw error;
  } finally {
    reader.releaseLock();
  }
  throw new RequestError(400, "请求资料格式错误。");
}

// The caller of this helper has already validated the bearer token with GoTrue.
export function sessionId(token: string): string | undefined {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.session_id === "string" && uuid.test(payload.session_id)
      ? payload.session_id : undefined;
  } catch {
    return undefined;
  }
}

export async function clientBucket(request: Request, secret: string, scope: string) {
  const address = request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bucket = encoder.encode(`${scope}:${Math.floor(Date.now() / 3_600_000)}:${address}`);
  const digest = await crypto.subtle.sign("HMAC", key, bucket);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function legacyCanvasSession(url: string, apiKey: string, auth: string) {
  const unauthorized = "登录已失效，请重新登录。";
  const match = /^Bearer (\S+)$/i.exec(auth);
  if (!match) throw new RequestError(401, unauthorized);
  const response = await fetch(url + "/auth/v1/user", { headers: { apikey: apiKey, Authorization: auth } });
  if (response.status >= 500) throw new RequestError(503, "账号服务暂时不可用。");
  if (!response.ok) throw new RequestError(401, unauthorized);
  const user = await response.json();
  const sid = sessionId(match[1]);
  if (!sid || typeof user.id !== "string" || !uuid.test(user.id) || user.app_metadata?.canvas_account !== true) {
    throw new RequestError(401, unauthorized);
  }
  if (user.app_metadata.canvas_email) {
    throw new RequestError(409, "此账号已绑定邮箱，请使用邮箱账号入口。");
  }
  if (typeof user.app_metadata.canvas_handle !== "string" || await handleIdentity(user.app_metadata.canvas_handle) !== user.email) {
    throw new RequestError(401, unauthorized);
  }
  return { id: user.id as string, email: user.email as string, sid };
}

export async function withPasswordProof<T>(
  url: string, apiKey: string, user: { id: string; email: string }, password: unknown,
  use: (proofSessionId: string) => Promise<T>,
): Promise<T> {
  if (typeof password !== "string" || !password) throw new RequestError(400, "请输入当前密码。");
  const response = await fetch(url + "/auth/v1/token?grant_type=password", {
    method: "POST", headers: { apikey: apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: user.email, password }),
  });
  if (!response.ok) {
    if (response.status === 429) throw new RequestError(429, "验证次数过多，请稍后再试。");
    if (response.status >= 500) throw new RequestError(503, "账号服务暂时不可用。");
    throw new RequestError(400, "当前密码验证失败。");
  }
  const proof = await response.json();
  if (typeof proof.access_token !== "string") throw new RequestError(503, "账号服务暂时不可用。");
  try {
    const sid = sessionId(proof.access_token);
    if (!sid || proof.user?.id !== user.id) throw new RequestError(401, "登录已失效，请重新登录。");
    return await use(sid);
  } finally {
    await fetch(url + "/auth/v1/logout?scope=local", {
      method: "POST", headers: { apikey: apiKey, Authorization: "Bearer " + proof.access_token },
    }).catch(() => undefined);
  }
}
