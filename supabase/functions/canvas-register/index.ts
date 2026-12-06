import { headers, reply } from "../_shared/canvasEdge.ts";

// Older downloaded clients still call this route. Direct them to email signup.
Deno.serve(request => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  return reply(410, { error: "用户名注册已升级为邮箱注册。请打开最新版 SugarV Canvas，用邮箱创建账户。" });
});
