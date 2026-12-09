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
export { agentGalleryHtml };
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
const galleryControls = [
  { id: "previous", label: "上一个状态" },
  { id: "next", label: "下一个状态" },
  { id: "play", label: "播放 / 暂停轮播" },
  { id: "grid", label: "切换总览 / 单项视图" },
  ...agentLoadingStates.flatMap(({ id, zh }) => [
    { id: "card:" + id, label: "状态卡片 · " + zh },
    { id: "dot:" + id, label: "分页圆点 · " + zh },
    { id: "preview:" + id, label: "预览缩略图 · " + zh },
  ]),
];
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

function AgentGallery({ edit }: { edit: boolean }) {
  const controls = useRef(new Map<string, HTMLButtonElement>());
  const port = useRef<MessagePort | null>(null);
  useLayoutEffect(() => () => port.current?.close(), [edit]);

  function connect(frame: HTMLIFrameElement) {
    if (edit || !frame.contentWindow) return;
    port.current?.close();
    const channel = new MessageChannel();
    port.current = channel.port1;
    channel.port1.onmessage = ({ data }) => {
      if (!Number.isSafeInteger(data?.request) || typeof data.control !== "string") return;
      const button = controls.current.get(data.control);
      if (!button) return;
      // The same capture handler handles these and ordinary widget buttons.
      const handled = !button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      channel.port1.postMessage({ request: data.request, handled });
    };
    // A sandboxed srcdoc has an opaque origin. Only this frame receives its port.
    frame.contentWindow.postMessage("sugarv-gallery-controls", "*", [channel.port2]);
  }

  return (
    <div className="sugarv-widget" data-sugarv-widget={galleryId} inert={edit}>
      <div className="sugarv-widget-object" hidden>
        {galleryControls.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            data-flow-control={id}
            aria-label={label}
            tabIndex={-1}
            ref={(node) => {
              if (node) controls.current.set(id, node);
              else controls.current.delete(id);
            }}
          />
        ))}
      </div>
      <iframe
        key={edit ? "edit" : "preview"}
        className="sv-agent-gallery"
        title="Agent 加载动效总览"
        srcDoc={agentGalleryHtml}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        loading="lazy"
        inert={edit}
        tabIndex={edit ? -1 : 0}
        onLoad={(event) => connect(event.currentTarget)}
      />
    </div>
  );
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
  if (id === galleryId) return <AgentGallery edit={edit} />;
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
