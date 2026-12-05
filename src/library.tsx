import {
  Component,
  useLayoutEffect,
  useRef,
  type ComponentType,
  type ReactNode,
} from "react";
import { catalog } from "../library/catalog";
import { Compare } from "../library/blocks/image-compare/Compare";
import { AgentLoadingCard, agentLoadingStates } from "../library/blocks/agent-loading/AgentLoading";
import agentGalleryHtml from "../library/blocks/agent-loading/gallery.html?raw";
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
export const agentGroup = "Agent 加载动效";
const galleryId = "agent-loading-gallery";
const agentCards = agentLoadingStates.map((state) => ({
  id: "agent-" + state.id,
  name: state.label,
  label: state.zh,
  group: agentGroup,
  description: state.zh + "加载状态，点击卡片可重播。",
  Demo: () => <AgentLoadingCard state={state.id} />,
}));
export const widgets = [
  ...catalog,
  {
    id: galleryId,
    name: "Agent Loading States Gallery",
    label: "加载动效总览",
    group: agentGroup,
    description: "浏览全部 20 种状态，点开卡片可重播，也可用方向键或滑动切换。",
  },
  ...agentCards,
];

const registry = new Map<string, { Demo: ComponentType; css?: string }>(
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
for (const card of agentCards) registry.set(card.id, { Demo: card.Demo });

export function widgetSize(id: string, device: "desktop" | "mobile" = "desktop"): { w: number; h: number } {
  if (id === galleryId) return device === "mobile" ? { w: 358, h: 500 } : { w: 760, h: 540 };
  if (agentCards.some((card) => card.id === id)) return { w: 200, h: 202 };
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
  if (id === galleryId) {
    return (
      <iframe
        className="sv-agent-gallery"
        data-sugarv-widget={id}
        title="Agent 加载动效总览"
        srcDoc={agentGalleryHtml}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        loading="lazy"
        inert={edit}
        tabIndex={edit ? -1 : 0}
      />
    );
  }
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
      {css && <style>{css}</style>}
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
