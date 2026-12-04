import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Project } from "./model";
import { Content } from "./Content";
import "./player.css";

function Player({ project }: { project: Project }) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(document.documentElement.clientWidth);
  useLayoutEffect(() => {
    const element = host.current!;
    const resize = new ResizeObserver(() => setWidth(element.clientWidth));
    resize.observe(element);
    setWidth(element.clientWidth);
    return () => resize.disconnect();
  }, []);
  const device = width <= 680 ? "mobile" : "desktop";
  const size = project.pages[device];
  const scale = Math.min(1, width / size.w);
  return (
    <div
      ref={host}
      className="sv-output"
      style={{ backgroundColor: project.background }}
    >
      <div
        className="sv-output-bounds"
        style={{ width: size.w * scale, height: size.h * scale }}
      >
        <main
          className="sv-output-page"
          aria-label={project.name}
          data-device={device}
          style={{
            width: size.w,
            height: size.h,
            transform: `scale(${scale})`,
            backgroundColor: project.background,
          }}
        >
          {project.items.map((item) => {
            const { x, y, w, h } = item.frames[device];
            return (
              <div
                className="sv-output-item"
                key={item.id}
                data-item-id={item.id}
                data-kind={item.kind}
                style={{ left: x, top: y, width: w, height: h }}
              >
                <Content item={item} device={device} />
              </div>
            );
          })}
        </main>
      </div>
    </div>
  );
}

const project: Project = JSON.parse(
  document.getElementById("sv-page-data")!.textContent!,
);
createRoot(document.getElementById("sv-page-mount")!).render(
  <Player project={project} />,
);
