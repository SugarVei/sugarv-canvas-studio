import { useEffect, useRef, useState } from "react";
import { animations } from "./drawings";
import { agentLoadingStates, type AgentLoadingState } from "./states";
import "./AgentLoading.css";

export { agentLoadingStates, type AgentLoadingState } from "./states";

const outline =
  "M .285 0 H .715 C .831 0 .892 .013 .939 .06 C .986 .107 1 .172 1 .285 V .715 C 1 .828 .986 .893 .939 .94 C .892 .987 .831 1 .715 1 H .285 C .169 1 .108 .987 .061 .94 C .014 .893 0 .828 0 .715 V .285 C 0 .172 .014 .107 .061 .06 C .108 .013 .169 0 .285 0 Z";

export function AgentLoadingCard({ state }: { state: AgentLoadingState }) {
  const info = agentLoadingStates.find((entry) => entry.id === state)!;
  const surface = useRef<HTMLCanvasElement>(null);
  const controls = useRef<{ replay(): void; toggle(): void } | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const canvas = surface.current!;
    const ctx = canvas.getContext("2d");
    const animation = animations.get(state);
    if (!animation || !ctx) return;
    const { duration, draw } = animation;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let moving = !preference.matches;
    let elapsed = moving ? info.phase : duration * .58;
    let visible = false;
    let frame = 0;
    let lastPaint: number | undefined;
    setPaused(!moving);

    const paint = () => {
      const scale = canvas.width / 200;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, 200, 200);
      ctx.save();
      ctx.lineCap = ctx.lineJoin = "round";
      const t = elapsed % duration;
      draw(ctx, t, t / duration);
      ctx.restore();
    };

    function tick(now: number) {
      if (lastPaint === undefined || now - lastPaint >= 1000 / 60 - 1) {
        if (lastPaint !== undefined) elapsed += Math.min((now - lastPaint) / 1000, .2);
        lastPaint = now;
        paint();
      }
      frame = requestAnimationFrame(tick);
    }

    function sync() {
      cancelAnimationFrame(frame);
      lastPaint = undefined;
      if (visible && !document.hidden) {
        paint();
        if (moving) frame = requestAnimationFrame(tick);
      }
    }

    function resize() {
      const width = Math.max(canvas.clientWidth, canvas.getBoundingClientRect().width);
      const side = Math.min(1800, Math.max(1, Math.ceil(width * window.devicePixelRatio)));
      if (canvas.width !== side || canvas.height !== side) {
        canvas.width = canvas.height = side;
        if (visible) paint();
      }
    }

    function setMoving(value: boolean) {
      moving = value;
      setPaused(!value);
      sync();
    }

    function onPreferenceChange() {
      if (preference.matches) elapsed = duration * .58;
      setMoving(!preference.matches);
    }

    controls.current = {
      replay() { elapsed = 0; setMoving(true); },
      toggle() { setMoving(!moving); },
    };
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) resize();
      sync();
    });
    const sizes = new ResizeObserver(resize);
    visibility.observe(canvas);
    sizes.observe(canvas.closest(".sugarv-widget") ?? canvas);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", sync);
    preference.addEventListener("change", onPreferenceChange);

    return () => {
      controls.current = null;
      cancelAnimationFrame(frame);
      sizes.disconnect();
      visibility.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", sync);
      preference.removeEventListener("change", onPreferenceChange);
    };
  }, [info.phase, state]);

  return (
    <div className="sv-agent-loading" data-state={state}>
      <button className="sv-agent-loading__card" type="button"
        aria-label={`重新播放 ${info.label}`} onClick={() => controls.current?.replay()}>
        <svg className="sv-agent-loading__face" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <path d={outline} fill="#1b1a1d" />
        </svg>
        <canvas ref={surface} width="200" height="200" aria-hidden="true" />
        <span lang="en" className="sv-agent-loading__label">{info.label}</span>
      </button>
      <button className="sv-agent-loading__playback" type="button" onClick={() => controls.current?.toggle()}
        aria-label={`${paused ? "继续" : "暂停"}播放 ${info.label}`} title={paused ? "继续播放" : "暂停播放"}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
          {paused ? <path d="M7 4.5v15L20 12z" /> : <path d="M6 4h4v16H6zm8 0h4v16h-4z" />}
        </svg>
      </button>
    </div>
  );
}
