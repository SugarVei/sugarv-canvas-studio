import { useEffect, useState } from "react";
import type { UiComponent } from "./componentFormat";
import { clipboardHashes } from "./clipboardComponents";
import { usePackageManagerPreference } from "./usePackageManagerPreference";

// Put the policy ahead of all imported markup, including a component's own head.
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
  "img-src data: blob:; media-src data: blob:; font-src data:; base-uri 'none'; " +
  "form-action 'none'; object-src 'none'; frame-src 'none'; connect-src 'none'";
const prefix = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">`;

type FrameProps = {
  component: UiComponent;
  inactive?: boolean;
};

function Frame({ component, inactive, clipboard = false }: FrameProps & { clipboard?: boolean }) {
  const preference = usePackageManagerPreference(clipboard && component.id === "lucian-272");
  return <iframe
    ref={preference.ref}
    name={preference.name}
    className="sv-imported-component"
    title={component.name}
    sandbox="allow-scripts allow-forms"
    allow={clipboard ? "clipboard-read 'none'; clipboard-write" : "clipboard-read 'none'; clipboard-write 'none'"}
    referrerPolicy="no-referrer"
    tabIndex={inactive ? -1 : undefined}
    style={inactive ? { pointerEvents: "none" } : undefined}
    srcDoc={prefix + component.html}
  />;
}

function VerifiedFrame({ component, expected }: { component: UiComponent; expected: string }) {
  const [checked, setChecked] = useState<{ html: string; allowed: boolean } | null>(null);
  const html = component.html;
  useEffect(() => {
    let active = true;
    async function verify() {
      let allowed = false;
      try {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(html));
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        allowed = hash === expected;
      } catch { /* An unavailable digest leaves the iframe permission disabled. */ }
      if (active) setChecked({ html, allowed });
    }
    void verify();
    return () => { active = false; };
  }, [html, expected]);
  // Allow is a navigation-time policy. Mount once after checking this exact document.
  if (!checked || checked.html !== html) return null;
  return <Frame component={component} clipboard={checked.allowed}/>;
}

export function ComponentFrame({ component, inactive = false }: FrameProps) {
  const expected = Object.hasOwn(clipboardHashes, component.id) && clipboardHashes[component.id];
  return expected && !inactive
    ? <VerifiedFrame key={component.id} component={component} expected={expected}/>
    : <Frame component={component} inactive={inactive}/>;
}
