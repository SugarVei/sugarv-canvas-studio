import { normalizeCanvasEmail, canvasEmailIdentity } from "../_shared/canvasEmail.ts";
import { validatePassword } from "../_shared/canvasIdentity.ts";
import { headers, reply, readRequest, clientBucket, legacyCanvasSession, withPasswordProof, RequestError, uuid } from "../_shared/canvasEdge.ts";

type Purpose = "signup" | "reset" | "bind";
const invalidCode = "验证码无效、已过期或已使用。请重新获取。";
const unavailable = "邮箱账号服务暂时不可用，请稍后重试。";
const mailUnavailable = "验证码邮件暂时无法发送，请稍后重试。";
const purposeNames: Record<Purpose, string> = {
  signup: "注册账号", reset: "重置密码", bind: "绑定邮箱",
};

function drawCode() {
  const buffer = new Uint32Array(1);
  // Discard the remainder so every six-digit value is equally likely.
  const limit = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
  do { crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
  return String(buffer[0] % 1_000_000).padStart(6, "0");
}

async function codeHash(secret: string, purpose: Purpose, email: string, owner: string | null, code: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, encoder.encode(JSON.stringify(["canvas-email-v1", purpose, email, owner, code])));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function sendCode(apiKey: string, email: string, code: string, purpose: Purpose, ticket: string) {
  const subject = `SugarV Canvas · ${purposeNames[purpose]}验证码`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey, "Content-Type": "application/json",
      "Idempotency-Key": "canvas-verify/" + ticket,
    },
    body: JSON.stringify({
      from: Deno.env.get("CANVAS_EMAIL_FROM") || "SugarV Canvas <canvas@sugarv.mom>",
      to: [email], subject,
      text: `你正在 SugarV Canvas 网页设计工作台${purposeNames[purpose]}。\n\n验证码：${code}\n\n请在工作台输入此验证码，10 分钟内有效。如果你没有发起此次操作，可以忽略这封邮件。`,
    }),
  }).catch(() => null);
  if (!response?.ok || typeof (await response.json().catch(() => null))?.id !== "string") {
    throw new RequestError(503, mailUnavailable);
  }
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405, { error: "请使用邮箱账号表单。" });
  try {
    const apiKey = request.headers.get("apikey");
    const publicKeys = Object.values(JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}"));
    if (!apiKey || (!publicKeys.includes(apiKey) && apiKey !== Deno.env.get("SUPABASE_ANON_KEY"))) {
      throw new RequestError(401, "邮箱账号服务配置有误。");
    }
    const url = Deno.env.get("SUPABASE_URL"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !service) throw new Error("Missing Auth configuration");
    const input = await readRequest(request);
    const { action, purpose } = input;
    if ((action !== "request" && action !== "complete") ||
        (purpose !== "signup" && purpose !== "reset" && purpose !== "bind")) {
      throw new RequestError(400, "邮箱操作无效。");
    }
    let mailbox: string;
    try {
      mailbox = normalizeCanvasEmail(typeof input.email === "string" ? input.email : "");
    } catch (error) {
      throw new RequestError(400, (error as Error).message);
    }
    const authHeaders = { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" };
    async function rpc(name: string, args: object) {
      const response = await fetch(url + "/rest/v1/rpc/" + name, {
        method: "POST", headers: authHeaders, body: JSON.stringify(args),
      });
      if (!response.ok) throw new Error("Account storage unavailable");
      return await response.json();
    }
    const user = purpose === "bind" ? await legacyCanvasSession(url, apiKey, request.headers.get("authorization") || "") : null;
    const scope = { purpose, mailbox, owner_id: user?.id ?? null, session_id: user?.sid ?? null };

    if (action === "request") {
      const mailKey = Deno.env.get("CANVAS_RESEND_API_KEY");
      if (!mailKey) throw new RequestError(503, mailUnavailable);
      const code = drawCode();
      const args = {
        ...scope, code_hash: await codeHash(service, purpose, mailbox, scope.owner_id, code),
        client_key: await clientBucket(request, service, "canvas-email"),
      };
      const begin = (proof: string | null) => rpc("canvas_email_begin", { ...args, proof_session_id: proof });
      const result = user ? await withPasswordProof(url, apiKey, user, input.currentPassword, begin) : await begin(null);
      switch (result?.state) {
        case "skip": return reply(200, { ok: true });
        case "cooldown": throw new RequestError(429, "请在 60 秒后再获取验证码。");
        case "limit": throw new RequestError(429, "发送次数过多，请稍后重试。");
        case "auth": throw new RequestError(401, "登录已失效，请重新登录。");
        case "send":
          if (typeof result.ticket !== "string" || !uuid.test(result.ticket)) throw new Error("Invalid challenge");
          await sendCode(mailKey, mailbox, code, purpose, result.ticket);
          return reply(200, { ok: true });
        default: throw new Error("Unexpected challenge state");
      }
    }

    if (typeof input.code !== "string" || !/^\d{6}$/.test(input.code)) throw new RequestError(400, "请输入邮件中的六位验证码。");
    if (purpose !== "bind") {
      try {
        if (typeof input.password !== "string") throw new Error("请输入新密码。");
        validatePassword(input.password);
      } catch (error) {
        throw new RequestError(400, (error as Error).message);
      }
    }
    const check = {
      ...scope, code_hash: await codeHash(service, purpose, mailbox, scope.owner_id, input.code),
    };
    const proof = await rpc("canvas_email_prepare", check);
    if (typeof proof?.ticket !== "string" || !uuid.test(proof.ticket)) throw new RequestError(400, invalidCode);
    const metadata = { canvas_email_proof: proof.ticket };
    const alias = await canvasEmailIdentity(mailbox);
    const create = purpose === "signup";
    if (create ? proof.owner_id !== null :
        typeof proof.owner_id !== "string" || !uuid.test(proof.owner_id) || (user && user.id !== proof.owner_id)) {
      throw new RequestError(400, invalidCode);
    }
    const attributes = create
      ? { email: alias, email_confirm: true, password: input.password, app_metadata: { ...metadata, canvas_account: true, canvas_email: mailbox } }
      : purpose === "bind"
        ? { email: alias, email_confirm: true, app_metadata: { ...metadata, canvas_email: mailbox } }
        : { password: input.password, app_metadata: metadata };
    // GoTrue writes the credential and the proof marker in one transaction. The
    // SQL trigger validates the target/expiry/session, consumes the challenge,
    // and strips the marker before a user or a JWT can read it.
    const response = await fetch(url + "/auth/v1/admin/users" + (create ? "" : "/" + proof.owner_id), {
      method: create ? "POST" : "PUT", headers: authHeaders, body: JSON.stringify(attributes),
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      if (failure.error_code === "weak_password") throw new RequestError(422, "请换一个更强的新密码。");
      if (["email_exists", "user_already_exists", "email_conflict_identity_not_deletable"].includes(failure.error_code)) {
        throw new RequestError(400, invalidCode);
      }
      const remaining = await rpc("canvas_email_prepare", check);
      if (remaining?.ticket !== proof.ticket) throw new RequestError(400, invalidCode);
      throw new RequestError(503, unavailable);
    }
    return reply(200, { ok: true });
  } catch (error) {
    return error instanceof RequestError ? reply(error.status, { error: error.message }) : reply(503, { error: unavailable });
  }
});
