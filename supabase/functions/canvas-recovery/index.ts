import { handleIdentity, validatePassword } from "../_shared/canvasIdentity.ts";
import { recoveryDigest } from "../_shared/canvasRecovery.ts";

import { headers, reply, readRequest, clientBucket, legacyCanvasSession, withPasswordProof, RequestError, uuid } from "../_shared/canvasEdge.ts";

const unauthorized = "登录已失效，请重新登录。";
const invalidRecovery = "用户名或恢复码不正确，或恢复码已失效。";
const unavailable = "找回服务暂时不可用，请稍后重试。";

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
    if (action !== "status" && await rpc("canvas_allow_recovery", { client_key: await clientBucket(request, service, "canvas-recovery") }) !== true) {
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

    const user = await legacyCanvasSession(url, apiKey, request.headers.get("authorization") || "");
    const settings = { owner_id: user.id, session_id: user.sid };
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
    await withPasswordProof(url, apiKey, user, input.currentPassword, async proofSession => {
      const issued = await rpc("canvas_issue_recovery", { ...settings, proof_session_id: proofSession, code_hash: digest });
      if (issued !== true) throw new RequestError(401, unauthorized);
    });
    return reply(200, { ok: true });
  } catch (error) {
    return error instanceof RequestError
      ? reply(error.status, { error: error.message })
      : reply(503, { error: unavailable });
  }
});
