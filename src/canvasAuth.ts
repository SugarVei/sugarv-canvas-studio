import { createClient } from "@supabase/supabase-js";
import { handleIdentity, normalizeHandle, validatePassword } from "../supabase/functions/_shared/canvasIdentity";

export const url = import.meta.env.VITE_CANVAS_SUPABASE_URL || "https://yhtrifqtjcnhynpyndbz.supabase.co";
export const publishableKey = import.meta.env.VITE_CANVAS_SUPABASE_KEY || "sb_publishable_ARcJifW_WeVgG_i6VBNtvQ_Bq_blHXj";
export const authClient = createClient(url, publishableKey, {
  auth: { storageKey: "sugarv-canvas:auth:v1", detectSessionInUrl: false },
});

export async function signInAccount(identifier: string, password: string) {
  const email = await handleIdentity(identifier);
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429) throw new Error("登录次数较多，请稍后再试。");
    if (error.code === "invalid_credentials") throw new Error("用户名或密码有误。");
    throw new Error("登录未完成，请检查网络后重试。");
  }
  if (!data.session || data.user.app_metadata.canvas_account !== true) {
    await signOutAccount();
    throw new Error("这个账号无法打开 Canvas 工作区。");
  }
}

export async function registerAccount(identifier: string, password: string, recoveryCode: string) {
  const handle = normalizeHandle(identifier);
  validatePassword(password);
  let response: Response;
  try {
    response = await fetch(url + "/functions/v1/canvas-register", {
      method: "POST", headers: { apikey: publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ handle, password, recoveryCode }),
    });
  } catch {
    throw new Error("无法连接注册服务，请检查网络后重试。");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.error === "string" ? body.error : "注册未完成，请稍后重试。");
  }
  try {
    await signInAccount(handle, password);
  } catch {
    throw new Error("账号已创建，请切换到登录并使用刚才的用户名和密码。");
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
  return createClient(url, publishableKey, { accessToken: async () => session.access_token });
}
