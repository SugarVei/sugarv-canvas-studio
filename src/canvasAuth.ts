import { createClient } from "@supabase/supabase-js";
import { handleIdentity, validatePassword } from "../supabase/functions/_shared/canvasIdentity";
import { canvasEmailIdentity, normalizeCanvasEmail } from "../supabase/functions/_shared/canvasEmail";

export const url = import.meta.env.VITE_CANVAS_SUPABASE_URL || "https://yhtrifqtjcnhynpyndbz.supabase.co";
export const publishableKey = import.meta.env.VITE_CANVAS_SUPABASE_KEY || "sb_publishable_ARcJifW_WeVgG_i6VBNtvQ_Bq_blHXj";
export const authStorageKey = "sugarv-canvas:auth:v1";
export const workspaceConnectionIssue = "canvas-workspace-connection-issue";
export const authClient = createClient(url, publishableKey, {
  auth: { storageKey: authStorageKey, detectSessionInUrl: false },
});

export type WorkspaceIdentity = { id: string; email: string | null; handle: string | null };

export async function verifyWorkspaceSession(accessToken: string, signal: AbortSignal): Promise<WorkspaceIdentity | null> {
  // The RPC checks the current membership and auth.sessions row, including revocation.
  const response = await fetch(url + "/rest/v1/rpc/canvas_workspace_session", {
    method: "POST", cache: "no-store", signal,
    headers: { apikey: publishableKey, Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: "{}",
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("无法验证账户会话。");
  const text = await response.text();
  const value = text ? JSON.parse(text) : null;
  if (value === null) return null;
  if (typeof value.id !== "string" || !(value.email === null || typeof value.email === "string") ||
      !(value.handle === null || typeof value.handle === "string") || !(value.email || value.handle)) {
    throw new Error("无法读取账号信息。");
  }
  return { id: value.id, email: value.email, handle: value.handle };
}

async function signInWithIdentity(email: string, password: string, invalidMessage: string) {
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429) throw new Error("登录次数较多，请稍后再试。");
    if (error.code === "invalid_credentials") throw new Error(invalidMessage);
    throw new Error("登录未完成，请检查网络后重试。");
  }
  if (!data.session || data.user.app_metadata.canvas_account !== true) {
    await signOutAccount();
    throw new Error("这个账号无法打开 Canvas 工作区。");
  }
}

export async function signInAccount(email: string, password: string) {
  await signInWithIdentity(await canvasEmailIdentity(email), password, "邮箱或密码有误。");
}

export async function signInLegacyAccount(handle: string, password: string) {
  await signInWithIdentity(await handleIdentity(handle), password, "原用户名或密码有误。已绑定邮箱的账号请使用邮箱登录。");
}

type EmailPurpose = "signup" | "reset" | "bind";
type EmailRequest =
  | { action: "request"; purpose: EmailPurpose; email: string; currentPassword?: string }
  | { action: "complete"; purpose: EmailPurpose; email: string; code: string; password?: string };

async function callEmailService(body: EmailRequest) {
  const headers: Record<string, string> = { apikey: publishableKey, "Content-Type": "application/json" };
  if (body.purpose === "bind") {
    const { data, error } = await authClient.auth.getSession();
    if (error || !data.session) throw new Error("请用原用户名和密码登录，再绑定邮箱。");
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  const address = normalizeCanvasEmail(body.email);
  let response: Response;
  try {
    response = await fetch(url + "/functions/v1/canvas-email", {
      method: "POST", headers, cache: "no-store",
      body: JSON.stringify({ ...body, email: address }),
    });
  } catch {
    throw new Error("无法连接邮箱服务，请检查网络后重试。");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) {
    throw new Error(typeof result?.error === "string" ? result.error : "操作未完成，请稍后重试。");
  }
}

export async function requestEmailCode(purpose: EmailPurpose, email: string, currentPassword?: string) {
  await callEmailService({ action: "request", purpose, email, currentPassword });
}

export async function completeEmailSignup(email: string, code: string, password: string) {
  validatePassword(password);
  await callEmailService({ action: "complete", purpose: "signup", email, code, password });
  try {
    await signInAccount(email, password);
  } catch {
    throw new Error("账号已创建，请返回登录，使用刚才的邮箱和密码。");
  }
}

export async function completeEmailReset(email: string, code: string, password: string) {
  validatePassword(password);
  await callEmailService({ action: "complete", purpose: "reset", email, code, password });
}

export async function completeEmailBinding(email: string, code: string) {
  await callEmailService({ action: "complete", purpose: "bind", email, code });
  const { data, error } = await authClient.auth.refreshSession();
  if (error || !data.user?.app_metadata.canvas_email) {
    throw new Error("邮箱已绑定。请用该邮箱和原密码重新登录。");
  }
}

export async function signOutAccount() {
  const { error } = await authClient.auth.signOut({ scope: "local" });
  if (error) throw new Error("退出未完成，请检查网络后重试。");
}

export async function getAccountClient(ownerId: string) {
  const { data, error } = await authClient.auth.getSession();
  const session = data.session;
  if (error || !session || session.user.id !== ownerId || session.user.app_metadata.canvas_account !== true) {
    throw new Error("账号已切换或登录已过期，请重新登录。");
  }
  // Bind each request to the session that initiated it, including in-flight saves
  // from a tab that is about to receive another user's sign-in event.
  return createClient(url, publishableKey, {
    accessToken: async () => session.access_token,
    global: {
      fetch: async (input, init) => {
        try {
          const result = await fetch(input, init);
          if (result.status === 401 || result.status === 403) window.dispatchEvent(new Event(workspaceConnectionIssue));
          return result;
        } catch (error) {
          if (!init?.signal?.aborted) window.dispatchEvent(new Event(workspaceConnectionIssue));
          throw error;
        }
      },
    },
  });
}
