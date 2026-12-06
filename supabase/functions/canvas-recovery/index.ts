import { handleIdentity, validatePassword } from "../_shared/canvasIdentity.ts";
import { recoveryDigest } from "../_shared/canvasRecovery.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
const unauthorized = "登录已失效，请重新登录。";
const invalidRecovery = "用户名或恢复码不正确，或恢复码已失效。";
const unavailable = "找回服务暂时不可用，请稍后重试。";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function reply(status: number, data: object) {
  return new Response(JSON.stringify(data), { status, headers });
}

async function readRequest(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "请使用找回密码表单。");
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
function sessionId(token: string): string | undefined {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.session_id === "string" && uuid.test(payload.session_id)
      ? payload.session_id : undefined;
  } catch {
    return undefined;
  }
}

async function clientBucket(request: Request, secret: string) {
  const address = request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bucket = encoder.encode(`canvas-recovery:${Math.floor(Date.now() / 3_600_000)}:${address}`);
  const digest = await crypto.subtle.sign("HMAC", key, bucket);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405, { error: "请使用找回密码表单。" });
  try {
    const publicKeys = Object.values(JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}"));
    const apiKey = request.headers.get("apikey");
    if (!apiKey || (!publicKeys.includes(apiKey) && apiKey !== Deno.env.get("SUPABASE_ANON_KEY"))) {
      throw new RequestError(401, "找回服务配置有误。");
    }
    const input = await readRequest(request);
    const url = Deno.env.get("SUPABASE_URL");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !service) throw new Error("Missing service configuration");
    const adminHeaders = { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" };
    async function rpc(name: string, args: object) {
      const result = await fetch(url + "/rest/v1/rpc/" + name, {
        method: "POST", headers: adminHeaders, body: JSON.stringify(args),
      });
      if (!result.ok) throw new Error("Recovery storage unavailable");
      return await result.json();
    }
    const { action } = input;
    if (action !== "status" && action !== "issue" && action !== "reset") {
      throw new RequestError(400, "操作无效。");
    }
    if (action !== "status" && await rpc("canvas_allow_recovery", { client_key: await clientBucket(request, service) }) !== true) {
      throw new RequestError(429, "尝试次数过多，请稍后再试。");
    }
    if (action === "reset") {
      let email: string, digest: string;
      try {
        if (typeof input.handle !== "string" || typeof input.code !== "string") throw new Error();
        email = await handleIdentity(input.handle);
        digest = await recoveryDigest(input.code);
      } catch {
        throw new RequestError(400, invalidRecovery);
      }
      try {
        if (typeof input.password !== "string") throw new Error("请输入新密码。");
        validatePassword(input.password);
      } catch (error) {
        throw new RequestError(400, (error as Error).message);
      }
      const args = { identity_email: email, code_hash: digest };
      const owner = await rpc("canvas_recovery_owner", args);
      if (typeof owner !== "string" || !uuid.test(owner)) throw new RequestError(400, invalidRecovery);
      // GoTrue v2.199 updates password, sessions and app metadata together.
      // The database trigger consumes the code on the metadata update. A replay
      // causes this entire transaction to roll back, including the password.
      const result = await fetch(url + "/auth/v1/admin/users/" + owner, {
        method: "PUT", headers: adminHeaders,
        body: JSON.stringify({ password: input.password, app_metadata: { canvas_recovery_consume: digest } }),
      });
      if (!result.ok) {
        if (result.status === 422) throw new RequestError(422, "请换一个更强的新密码。");
        if (await rpc("canvas_recovery_owner", args) !== owner) throw new RequestError(400, invalidRecovery);
        throw new RequestError(503, unavailable);
      }
      return reply(200, { ok: true });
    }

    const auth = request.headers.get("authorization") || "";
    const match = /^Bearer (\S+)$/i.exec(auth);
    if (!match) throw new RequestError(401, unauthorized);
    const userResponse = await fetch(url + "/auth/v1/user", { headers: { apikey: apiKey, Authorization: auth } });
    if (!userResponse.ok) throw new RequestError(userResponse.status >= 500 ? 503 : 401, userResponse.status >= 500 ? unavailable : unauthorized);
    const user = await userResponse.json();
    const sid = sessionId(match[1]);
    if (!sid || typeof user.id !== "string" || !uuid.test(user.id) || user.app_metadata?.canvas_account !== true ||
        typeof user.app_metadata.canvas_handle !== "string" ||
        await handleIdentity(user.app_metadata.canvas_handle) !== user.email) {
      throw new RequestError(401, unauthorized);
    }
    const settings = { owner_id: user.id, session_id: sid };
    if (action === "status") {
      const configured = await rpc("canvas_recovery_status", settings);
      if (typeof configured !== "boolean") throw new RequestError(401, unauthorized);
      return reply(200, { ok: true, configured });
    }
    let digest: string;
    try {
      if (typeof input.code !== "string") throw new Error("请输入完整的恢复码。");
      digest = await recoveryDigest(input.code);
    } catch (error) {
      throw new RequestError(400, (error as Error).message);
    }
    if (typeof input.currentPassword !== "string" || !input.currentPassword) {
      throw new RequestError(400, "请输入当前密码。");
    }
    const proofResponse = await fetch(url + "/auth/v1/token?grant_type=password", {
      method: "POST", headers: { apikey: apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: input.currentPassword }),
    });
    if (!proofResponse.ok) {
      if (proofResponse.status === 429) throw new RequestError(429, "验证次数过多，请稍后再试。");
      if (proofResponse.status >= 500) throw new RequestError(503, unavailable);
      throw new RequestError(400, "当前密码验证失败。");
    }
    const proof = await proofResponse.json();
    if (typeof proof.access_token !== "string") throw new RequestError(503, unavailable);
    try {
      const proofSession = sessionId(proof.access_token);
      if (!proofSession || proof.user?.id !== user.id) throw new RequestError(401, unauthorized);
      const issued = await rpc("canvas_issue_recovery", { ...settings, proof_session_id: proofSession, code_hash: digest });
      if (issued !== true) throw new RequestError(401, unauthorized);
    } finally {
      // The password proof session is used only on the server for this request.
      await fetch(url + "/auth/v1/logout?scope=local", {
        method: "POST", headers: { apikey: apiKey, Authorization: "Bearer " + proof.access_token },
      }).catch(() => undefined);
    }
    return reply(200, { ok: true });
  } catch (error) {
    return error instanceof RequestError
      ? reply(error.status, { error: error.message })
      : reply(503, { error: unavailable });
  }
});
