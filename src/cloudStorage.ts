import { getAccountClient } from "./canvasAuth";
import { parseComponentPackage, type UiComponent } from "./componentFormat";
import { normalizeProject, type Project } from "./model";
import { validStoredProject } from "./storage";

export class DraftConflictError extends Error {
  constructor() {
    super("其他设备或窗口已保存这个草稿。请先下载当前草稿备份，再刷新载入云端版本。");
  }
}

function revisionNumber(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new Error("云端草稿版本异常");
  }
  return value;
}

export async function loadAccountDraft(ownerId: string, signal: AbortSignal) {
  const client = await getAccountClient(ownerId);
  signal.throwIfAborted();
  const { data, error } = await client.from("canvas_drafts")
    .select("project,revision").eq("owner_id", ownerId).abortSignal(signal).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const project = data.project;
  if (!validStoredProject(project)) {
    throw new Error("云端草稿资料不完整");
  }
  return { project: normalizeProject(project), revision: revisionNumber(data.revision) };
}

export async function saveAccountDraft(
  ownerId: string, project: Project, revision: number | null, signal: AbortSignal,
): Promise<number> {
  const client = await getAccountClient(ownerId);
  signal.throwIfAborted();
  const table = client.from("canvas_drafts");
  const write = revision === null
    ? table.insert({ owner_id: ownerId, project, revision: 1 })
    : table.update({ project, revision: revision + 1 }).eq("owner_id", ownerId).eq("revision", revision);
  const { data, error } = await write.select("revision").abortSignal(signal).maybeSingle();
  if (error?.code === "23505" || error?.code === "PGRST116") throw new DraftConflictError();
  if (error) throw error;
  if (!data) throw new DraftConflictError();
  return revisionNumber(data.revision);
}

export async function loadAccountComponents(ownerId: string, signal: AbortSignal) {
  const client = await getAccountClient(ownerId);
  const components: UiComponent[] = [];
  // Fetch in primary-key order. Moving past the last ID also works when the
  // server is configured to return fewer rows than the requested page size.
  let lastId: string | undefined;
  for (;;) {
    signal.throwIfAborted();
    let query = client.from("canvas_components").select("id,component")
      .eq("owner_id", ownerId).order("id").limit(100);
    if (lastId !== undefined) query = query.gt("id", lastId);
    const { data, error } = await query.abortSignal(signal);
    if (error) throw error;
    if (!data?.length) return components;
    const page = parseComponentPackage({
      format: "sugarv-components", version: 1, components: data.map(row => row.component),
    });
    if (page.some((item, i) => item.id !== data[i].id)) {
      throw new Error("云端组件编号与内容不符");
    }
    components.push(...page);
    lastId = data[data.length - 1].id;
  }
}

export async function saveAccountComponents(
  ownerId: string, components: UiComponent[], signal: AbortSignal,
): Promise<void> {
  const client = await getAccountClient(ownerId);
  signal.throwIfAborted();
  // One transaction for the selected import. Built-in library entries are
  // supplied by the app and never enter this write path.
  const rows = components.map(component => ({ owner_id: ownerId, id: component.id, component }));
  const { error } = await client.from("canvas_components").upsert(rows, {
    onConflict: "owner_id,id",
  }).abortSignal(signal);
  if (error) throw error;
}
