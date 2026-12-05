import type { KeyboardEvent, MouseEvent } from "react";
import type { CanvasItem, FlowLink } from "./model";

const buttonSelector =
  'button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]';

function readControls(root: HTMLElement) {
  const widget = root.matches("[data-sugarv-widget]")
    ? root
    : root.querySelector<HTMLElement>("[data-sugarv-widget]");
  if (!widget) return [];
  const content = widget.querySelector(".sugarv-widget-object");
  if (!content) return [];
  const buttons = Array.from(content.querySelectorAll<HTMLElement>(buttonSelector));
  const controls = buttons.map((element, index) => {
    const caption = (
      element.getAttribute("aria-label") ||
      element.getAttribute("title") ||
      (element instanceof HTMLInputElement ? element.value : element.textContent) ||
      ""
    ).replace(/\s+/g, " ").trim();
    const label = caption || `按钮 ${index + 1}`;
    // Component authors can identify a repeated row independently of its label,
    // DOM order, and state. Single controls use the component's stable CSS class.
    const declared = element.dataset.flowControl;
    const base = element.localName + "." + Array.from(element.classList).join(".");
    return { element, label, caption, declared, base };
  });
  const baseCounts = new Map<string, number>();
  for (const { base } of controls) baseCounts.set(base, (baseCounts.get(base) ?? 0) + 1);
  const keyed = controls.map(({ element, label, caption, declared, base }) => {
    const key = JSON.stringify(declared
      ? [widget.dataset.sugarvWidget, "id", declared]
      : [widget.dataset.sugarvWidget, base, baseCounts.get(base) === 1 ? "" : caption]);
    return { element, key, label };
  });
  // Never route a click to an arbitrary sibling when two controls have no
  // distinguishing identity. Those controls can opt in with data-flow-control.
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  for (const { key } of keyed) {
    if (seen.has(key)) ambiguous.add(key);
    seen.add(key);
  }
  return keyed.filter(({ key }) => !ambiguous.has(key));
}

export function getWidgetButtonOptions(root: HTMLElement): Array<{ key: string; label: string }> {
  return readControls(root).map(({ key, label }) => ({ key, label }));
}

export function itemNavigation(
  item: CanvasItem,
  links: FlowLink[],
  navigate: (screenId: string) => void,
) {
  const whole = links.find(link => !link.fromControl);
  const hasButtons = links.some(link => link.fromControl);
  const wrapperFocus = whole && item.kind !== "button";
  function matchButton(root: HTMLElement, target: EventTarget) {
    const button = target instanceof Element ? target.closest<HTMLElement>(buttonSelector) : null;
    if (!hasButtons || !button || !root.contains(button)) return;
    const control = readControls(root).find(control => control.element === button);
    if (!control) return;
    return links.find(link => link.fromControl === control.key);
  }
  function follow(event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>, link: FlowLink) {
    event.preventDefault();
    event.stopPropagation();
    navigate(link.toPageId);
  }
  return {
    whole,
    events: {
      role: wrapperFocus ? "link" : undefined,
      tabIndex: wrapperFocus ? 0 : undefined,
      onClickCapture: links.length ? (event: MouseEvent<HTMLElement>) => {
        let target = event.target;
        const native = event.nativeEvent;
        // Touch capture can retarget a real tap to the control's container.
        if (hasButtons && native instanceof PointerEvent && native.pointerType !== "mouse" &&
          event.detail > 0 && target instanceof Element && !target.closest(buttonSelector)) {
          const hit = target.ownerDocument.elementFromPoint(event.clientX, event.clientY);
          if (hit && target.contains(hit)) target = hit;
        }
        if (target instanceof Element && target.closest(':disabled, [aria-disabled="true"]')) return;
        const link = matchButton(event.currentTarget, target) ?? whole;
        if (link) follow(event, link);
      } : undefined,
      onKeyDownCapture: links.length ? (event: KeyboardEvent<HTMLElement>) => {
        if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
        if (event.currentTarget === event.target && whole) {
          follow(event, whole);
        } else if (item.kind === "widget" && event.target instanceof HTMLElement &&
          event.target.matches(buttonSelector) && !event.target.closest(':disabled, [aria-disabled="true"]')) {
          const link = matchButton(event.currentTarget, event.target) ?? whole;
          if (link) follow(event, link);
        }
      } : undefined,
    },
  };
}
