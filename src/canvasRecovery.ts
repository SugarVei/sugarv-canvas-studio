import { authClient, publishableKey, url } from "./canvasAuth";
import { normalizeHandle, validatePassword } from "../supabase/functions/_shared/canvasIdentity";

export function createRecoveryCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("").match(/.{6}/g)!.join("-");
}

type RecoveryRequest =
  | { action: "status" }
  | { action: "issue"; currentPassword: string; code: string }
  | { action: "reset"; handle: string; code: string; password: string };

async function requestRecovery(body: RecoveryRequest): Promise<{ configured?: boolean }> {
  const headers: Record<string, string> = { apikey: publishableKey, "Content-Type": "application/json" };
  if (body.action !== "reset") {
    const { data, error } = await authClient.auth.getSession();
    if (error || !data.session) throw new Error("请重新登录后再管理恢复码。");
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  let response: Response;
  try {
    response = await fetch(url + "/functions/v1/canvas-recovery", {
      method: "POST", headers, body: JSON.stringify(body), cache: "no-store",
    });
  } catch {
    throw new Error("无法连接账号服务，请检查网络后重试。");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) {
    throw new Error(typeof result?.error === "string" ? result.error : "账号服务暂时不可用，请稍后重试。");
  }
  return result;
}

export async function getRecoveryStatus() {
  const result = await requestRecovery({ action: "status" });
  if (typeof result.configured !== "boolean") throw new Error("无法读取恢复码状态，请重试。");
  return result.configured;
}

export async function replaceRecoveryCode(currentPassword: string, code: string) {
  await requestRecovery({ action: "issue", currentPassword, code });
}

export async function resetAccountPassword(identifier: string, code: string, password: string) {
  validatePassword(password);
  await requestRecovery({ action: "reset", handle: normalizeHandle(identifier), code, password });
}
