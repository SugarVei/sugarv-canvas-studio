import { getAccountClient } from "./canvasAuth";

const maxSourceBytes = 8 * 1024 * 1024;
const maxAvatarBytes = 128 * 1024;
const avatarPrefix = "data:image/webp;base64,";
const presetPattern = /^preset:(0[1-9]|[12][0-9]|3[0-5])$/;

function isAvatar(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (presetPattern.test(value)) return true;
  if (value.length > avatarPrefix.length + 4 * Math.ceil(maxAvatarBytes / 3)
    || !value.startsWith(avatarPrefix)) return false;
  const payload = value.slice(avatarPrefix.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(payload) || payload.length % 4 !== 0) return false;
  const bytes = atob(payload);
  return bytes.length >= 20 && bytes.length <= maxAvatarBytes
    && bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
}

export async function prepareAvatarUpload(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("请选择图片文件。");
  if (file.size > maxSourceBytes) throw new Error("图片不能超过 8 MB。");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error();
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
      side, side, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL("image/webp", 0.84);
    if (!isAvatar(result)) throw new Error();
    return result;
  } catch {
    throw new Error("无法处理这张图片，请换一张 JPG、PNG 或 WebP 图片。");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadAccountAvatar(ownerId: string, signal?: AbortSignal): Promise<string | null> {
  const client = await getAccountClient(ownerId);
  signal?.throwIfAborted();
  const request = client.from("canvas_profiles").select("avatar").eq("owner_id", ownerId);
  if (signal) request.abortSignal(signal);
  const { data, error } = await request.maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (!isAvatar(data.avatar)) throw new Error("保存的头像格式无效，请重新选择。");
  return data.avatar;
}

export async function saveAccountAvatar(ownerId: string, avatar: string, signal?: AbortSignal): Promise<void> {
  if (!isAvatar(avatar)) throw new Error("头像格式无效，请重新选择。");
  const client = await getAccountClient(ownerId);
  signal?.throwIfAborted();
  const request = client.from("canvas_profiles").upsert({ owner_id: ownerId, avatar }, { onConflict: "owner_id" });
  if (signal) request.abortSignal(signal);
  const { error } = await request;
  if (error) throw error;
}
