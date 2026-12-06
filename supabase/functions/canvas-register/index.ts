import { handleIdentity, normalizeHandle, validatePassword } from "../_shared/canvasIdentity.ts";
import { recoveryDigest } from "../_shared/canvasRecovery.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};

function reply(status: number, error?: string) {
  return new Response(JSON.stringify(error ? { error } : { ok: true }), { status, headers });
}

async function clientBucket(request: Request, secret: string) {
  const address = request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const hour = Math.floor(Date.now() / 3_600_000);
  const data = await crypto.subtle.sign("HMAC", key, encoder.encode(`canvas-register:${hour}:${address}`));
  return Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405, "请使用注册表单。");
  const publicKeys = Object.values(JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}"));
  const apiKey = request.headers.get("apikey");
  if (!apiKey || !publicKeys.includes(apiKey) && apiKey !== Deno.env.get("SUPABASE_ANON_KEY")) {
    return reply(401, "注册服务配置有误。");
  }
  if (!request.headers.get("content-type")?.includes("application/json")) return reply(415, "注册请求格式错误。");
  if (Number(request.headers.get("content-length")) > 2048) return reply(413, "注册信息过长。");
  let handle: string, password: string;
  let recoveryHash: string | undefined;
  try {
    const input = await request.text();
    if (input.length > 2048) return reply(413, "注册信息过长。");
    const values = JSON.parse(input);
    if (typeof values?.handle !== "string" || typeof values.password !== "string") return reply(400, "请填写用户名和密码。");
    handle = normalizeHandle(values.handle);
    password = values.password;
    validatePassword(password);
    if (values.recoveryCode !== undefined) {
      if (typeof values.recoveryCode !== "string") return reply(400, "恢复码格式不正确。");
      recoveryHash = await recoveryDigest(values.recoveryCode);
    }
  } catch (error) {
    return reply(400, error instanceof SyntaxError ? "注册请求格式错误。" : (error as Error).message);
  }
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminHeaders = { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" };
    const limit = await fetch(url + "/rest/v1/rpc/canvas_allow_registration", {
      method: "POST", headers: adminHeaders, body: JSON.stringify({ client_key: await clientBucket(request, service) }),
    });
    if (!limit.ok) return reply(503, "暂时无法注册，请稍后重试。");
    if (await limit.json() !== true) return reply(429, "注册次数较多，请稍后再试。");
    const result = await fetch(url + "/auth/v1/admin/users", {
      method: "POST", headers: adminHeaders,
      body: JSON.stringify({
        email: await handleIdentity(handle), password, email_confirm: true,
        app_metadata: { canvas_account: true, canvas_handle: handle, canvas_recovery_seed: recoveryHash },
        user_metadata: { canvas_handle: handle },
      }),
    });
    if (result.ok) return reply(201);
    const failure = await result.json().catch(() => ({}));
    if (["email_exists", "user_already_exists"].includes(failure.error_code ?? failure.code) ||
        (result.status === 422 && /already|registered/i.test(failure.msg ?? ""))) {
      return reply(409, "这个用户名已被使用。");
    }
    return reply(result.status === 422 ? 422 : 503, result.status === 422 ? "请换一个更强的密码再试。" : "注册暂未完成，请稍后重试。");
  } catch {
    return reply(503, "注册服务暂时不可用，请稍后重试。");
  }
});
