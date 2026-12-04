import {
  Component,
  useLayoutEffect,
  useRef,
  type ComponentType,
  type ReactNode,
} from "react";
import { catalog } from "../library/catalog";
import { Compare } from "../library/blocks/image-compare/Compare";
import { dimensions } from "../library/dimensions";
import license from "../library/LICENSE?raw";
import thirdParty from "../library/THIRD_PARTY.md?raw";
import fontLicense from "../library/Inter-OFL.txt?raw";
import packages from "../library/PACKAGE_LICENSES.txt?raw";
import "../library/widget-base.css";

const modules = import.meta.glob<Record<string, ComponentType>>(
  "../library/blocks/*/*.tsx",
  { eager: true },
);
const styles = import.meta.glob<string>("../library/blocks/*/*.css", {
  eager: true,
  query: "?inline",
  import: "default",
});

export const widgetNotices = [license, thirdParty, fontLicense, packages].join(
  "\n\n",
);
export const widgets = catalog;

const registry = new Map(
  catalog.map((block) => {
    const path = `../library/blocks/${block.id}/${block.file}`;
    const Demo = modules[path + ".tsx"]?.[block.file];
    const css = styles[path + ".css"];
    if (!Demo || !css) throw new Error(`组件资源缺失：${block.id}`);
    return [
      block.id,
      { Demo, css: `@scope ([data-sugarv-widget="${block.id}"]) {${css}}` },
    ];
  }),
);

export function widgetSize(id: string): { w: number; h: number } {
  const [w, h] = dimensions[id] ?? [300, 200];
  return { w, h };
}

class WidgetBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <span role="status">当前浏览器无法显示这个组件</span>
    ) : (
      this.props.children
    );
  }
}

export function Widget({
  id,
  edit = false,
  images,
}: {
  id: string;
  edit?: boolean;
  images?: string[];
}) {
  const item = registry.get(id);
  const stage = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!stage.current || !content.current) return;
    const host = stage.current;
    const object = content.current;
    const fit = () => {
      const size = widgetSize(id);
      const width = Math.max(size.w, object.offsetWidth);
      const height = Math.max(size.h, object.offsetHeight);
      if (!host.clientWidth || !host.clientHeight) return;
      object.style.setProperty(
        "--widget-scale",
        String(Math.min(host.clientWidth / width, host.clientHeight / height)),
      );
    };
    const observer = new ResizeObserver(fit);
    observer.observe(host);
    observer.observe(object);
    fit();
    return () => observer.disconnect();
  }, [id]);
  if (!item) return null;
  const { Demo, css } = item;
  return (
    <div
      ref={stage}
      className="sugarv-widget dtl-stage"
      data-sugarv-widget={id}
      data-theme="light"
      inert={edit}
    >
      <style>{css}</style>
      <div ref={content} className="sugarv-widget-object">
        <WidgetBoundary key={id}>
          {id === "image-compare" ? (
            <Compare beforeImage={images?.[0]} afterImage={images?.[1]} />
          ) : (
            <Demo />
          )}
        </WidgetBoundary>
      </div>
    </div>
  );
}
