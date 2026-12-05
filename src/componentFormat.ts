export interface ComponentInfo {
  id: string;
  name: string;
  category: string;
  width: number;
  height: number;
  description?: string;
  keywords?: string[];
  thumbnail?: string;
}

export type UiComponent = ComponentInfo & { html: string };
export type LibraryEntry = ComponentInfo & ({ html: string } | { file: string });

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function dimension(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12000;
}

export function parseComponentPackage(value: unknown): UiComponent[] {
  if (!record(value) || value.format !== "sugarv-components" || value.version !== 1 ||
      !Array.isArray(value.components) || !value.components.length) {
    throw new Error("请选择 SugarV 组件包 JSON 或独立 HTML 文件");
  }
  const ids = new Set<string>();
  return value.components.map((item: unknown, index: number) => {
    if (!record(item) || !nonempty(item.id) || !nonempty(item.name) ||
        !nonempty(item.category) || !nonempty(item.html) ||
        !dimension(item.width) || !dimension(item.height) ||
        (item.description !== undefined && typeof item.description !== "string") ||
        (item.keywords !== undefined && (!Array.isArray(item.keywords) ||
          !item.keywords.every((keyword: unknown) => typeof keyword === "string")))) {
      throw new Error(`第 ${index + 1} 个组件资料不完整，或尺寸超出 1–12000 像素`);
    }
    const id = item.id.trim();
    if (ids.has(id)) throw new Error(`组件编号重复：${id}`);
    ids.add(id);
    return {
      id, name: item.name.trim(), category: item.category.trim(),
      width: item.width, height: item.height, html: item.html,
      description: item.description, keywords: item.keywords as string[] | undefined,
      thumbnail: typeof item.thumbnail === "string" &&
        /^component-thumbnails\/[a-zA-Z0-9_-]+\.webp$/.test(item.thumbnail)
        ? item.thumbnail : undefined,
    };
  });
}

export async function readComponentFiles(files: File[]): Promise<UiComponent[]> {
  const result = new Map<string, UiComponent>();
  for (const file of files) {
    try {
      const content = await file.text();
      let components: UiComponent[];
      if (/\.html?$/i.test(file.name)) {
        if (!content.trim()) throw new Error("HTML 文件为空");
        const name = file.name.replace(/\.html?$/i, "");
        components = [{
          id: "html:" + file.name.normalize("NFC"), name, category: "HTML 组件",
          width: 560, height: 400, html: content,
        }];
      } else {
        components = parseComponentPackage(JSON.parse(content.replace(/^\uFEFF/, "")));
      }
      for (const component of components) {
        if (result.has(component.id)) throw new Error(`所选文件包含重复编号：${component.id}`);
        result.set(component.id, component);
      }
    } catch (error) {
      const reason = error instanceof SyntaxError ? "JSON 语法错误"
        : error instanceof Error ? error.message : "无法读取文件";
      throw new Error(`${file.name} · ${reason}`);
    }
  }
  return [...result.values()];
}
