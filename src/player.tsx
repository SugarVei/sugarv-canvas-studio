import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { normalizeProject, type Project } from "./model";
import { Content } from "./Content";
import "./player.css";

function Player({ project }: { project: Project }) {
  const normalized = normalizeProject(project as Project & Record<string, unknown>);
  const screens = normalized.screens;
  const links = normalized.links;

  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(document.documentElement.clientWidth);
  const [activeId, setActiveId] = useState<string>(() => {
    const hash = window.location.hash.replace(/^#page=/, "");
    return screens.some((s) => s.id === hash) ? hash : screens[0].id;
  });

  useLayoutEffect(() => {
    const element = host.current!;
    const resize = new ResizeObserver(() => setWidth(element.clientWidth));
    resize.observe(element);
    setWidth(element.clientWidth);
    return () => resize.disconnect();
  }, []);

  useEffect(() => {
    const onHash = () => {
      const hash = window.location.hash.replace(/^#page=/, "");
      if (screens.some((s) => s.id === hash)) setActiveId(hash);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [screens]);

  function navigateTo(targetId: string) {
    if (!screens.some((s) => s.id === targetId)) return;
    setActiveId(targetId);
    try {
      window.location.hash = `page=${targetId}`;
    } catch {
      // Ignore hash restrictions in sandboxed iframes
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const screen = screens.find((s) => s.id === activeId) ?? screens[0];
  const device = width <= 680 ? "mobile" : "desktop";
  const size = screen.pages[device];
  const scale = Math.min(1, width / size.w);

  const screenLinks = links.filter((l) => l.fromPageId === screen.id);

  return (
    <div
      ref={host}
      className="sv-output"
      style={{ backgroundColor: screen.background }}
    >
      <div
        className="sv-output-bounds"
        style={{ width: size.w * scale, height: size.h * scale }}
      >
        <main
          className="sv-output-page"
          aria-label={screen.name}
          data-device={device}
          style={{
            width: size.w,
            height: size.h,
            transform: `scale(${scale})`,
            backgroundColor: screen.background,
          }}
        >
          {screen.items.map((item) => {
            const { x, y, w, h } = item.frames[device];
            const itemLink = screenLinks.find((l) => l.fromItemId === item.id);
            return (
              <div
                className={
                  "sv-output-item" + (itemLink ? " sv-output-linked" : "")
                }
                key={item.id}
                data-item-id={item.id}
                data-kind={item.kind}
                style={{ left: x, top: y, width: w, height: h }}
                role={itemLink ? "link" : undefined}
                tabIndex={itemLink ? 0 : undefined}
                title={itemLink?.label}
                onClick={
                  itemLink
                    ? () => navigateTo(itemLink.toPageId)
                    : undefined
                }
                onKeyDown={
                  itemLink
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          navigateTo(itemLink.toPageId);
                        }
                      }
                    : undefined
                }
              >
                <Content item={item} device={device} />
              </div>
            );
          })}
        </main>
      </div>

      {screens.length > 1 && (
        <nav className="sv-output-nav" aria-label="页面导航">
          {screens.map((s) => (
            <button
              key={s.id}
              type="button"
              className={s.id === screen.id ? "active" : undefined}
              onClick={() => navigateTo(s.id)}
            >
              {s.name}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

const project: Project = JSON.parse(
  document.getElementById("sv-page-data")!.textContent!,
);
createRoot(document.getElementById("sv-page-mount")!).render(
  <Player project={project} />,
);
