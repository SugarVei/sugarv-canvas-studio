import { useEffect, useState } from "react";
import { usePreferenceKey } from "./workspaceScope";
import { Check, Plus, Sliders, X } from "lucide-react";

type RGB = { r: number; g: number; b: number };

const CUSTOM_SWATCH_KEY = "sugarv:custom-swatches:v1";

function clampByte(n: number): number {
  return Math.round(Math.max(0, Math.min(255, Number.isFinite(n) ? n : 0)));
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.trim().replace(/^#/, "");
  const full =
    clean.length === 3
      ? [...clean].map((c) => c + c).join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return { r: 255, g: 254, b: 251 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function isDarkColor(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45;
}

function loadCustomSwatches(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === "string")
      : [];
  } catch {
    return [];
  }
}

function saveCustomSwatches(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(0, 12)));
  } catch {
    // Ignore quota errors
  }
}

type RGBColorControlProps = {
  value: string;
  onChange: (hex: string) => void;
  label: string;
  presets?: string[];
  defaultOpenRgb?: boolean;
};

export function RGBColorControl({
  value,
  onChange,
  label,
  presets,
  defaultOpenRgb = true,
}: RGBColorControlProps) {
  const safeHex = /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : rgbToHex(hexToRgb(value));
  const rgb = hexToRgb(safeHex);

  const [hexDraft, setHexDraft] = useState(safeHex);
  const [rgbOpen, setRgbOpen] = useState(defaultOpenRgb);
  const swatchKey = usePreferenceKey(CUSTOM_SWATCH_KEY);
  const [customSwatches, setCustomSwatches] = useState<string[]>(() =>
    typeof window !== "undefined" ? loadCustomSwatches(swatchKey) : [],
  );

  useEffect(() => {
    setHexDraft(safeHex);
  }, [safeHex]);

  const commitHex = () => {
    const cleaned = hexDraft.trim().replace(/^#/, "");
    if (/^[a-f0-9]{6}$/i.test(cleaned)) {
      onChange("#" + cleaned.toLowerCase());
    } else if (/^[a-f0-9]{3}$/i.test(cleaned)) {
      onChange("#" + [...cleaned].map((c) => c + c).join("").toLowerCase());
    } else {
      setHexDraft(safeHex);
    }
  };

  const setChannel = (channel: keyof RGB, raw: number) => {
    const next: RGB = { ...rgb, [channel]: clampByte(raw) };
    onChange(rgbToHex(next));
  };

  const addCurrentToSwatches = () => {
    const lower = safeHex.toLowerCase();
    if (customSwatches.includes(lower)) return;
    const next = [lower, ...customSwatches].slice(0, 10);
    setCustomSwatches(next);
    saveCustomSwatches(swatchKey, next);
  };

  const removeCustomSwatch = (hex: string) => {
    const next = customSwatches.filter((c) => c !== hex);
    setCustomSwatches(next);
    saveCustomSwatches(swatchKey, next);
  };

  const channels: Array<{
    key: keyof RGB;
    name: string;
    gradient: string;
  }> = [
    {
      key: "r",
      name: "R",
      gradient: `linear-gradient(90deg, rgb(0,${rgb.g},${rgb.b}), rgb(255,${rgb.g},${rgb.b}))`,
    },
    {
      key: "g",
      name: "G",
      gradient: `linear-gradient(90deg, rgb(${rgb.r},0,${rgb.b}), rgb(${rgb.r},255,${rgb.b}))`,
    },
    {
      key: "b",
      name: "B",
      gradient: `linear-gradient(90deg, rgb(${rgb.r},${rgb.g},0), rgb(${rgb.r},${rgb.g},255))`,
    },
  ];

  return (
    <div className="rgb-studio">
      <div className="rgb-top-row">
        <div className="color-field">
          <label className="color-square" style={{ backgroundColor: safeHex }}>
            <input
              aria-label={label + "取色器"}
              type="color"
              value={safeHex}
              onChange={(e) => onChange(e.target.value)}
            />
          </label>
          <input
            className="hex"
            aria-label={label + "色值"}
            value={hexDraft.toUpperCase()}
            onChange={(e) => setHexDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={commitHex}
          />
        </div>
        <button
          type="button"
          className={"rgb-toggle-btn" + (rgbOpen ? " active" : "")}
          aria-expanded={rgbOpen}
          title="展开/收起 RGB 三色精确调色"
          onClick={() => setRgbOpen((v) => !v)}
        >
          <Sliders size={12.5} />
          <span>RGB</span>
        </button>
      </div>

      {rgbOpen && (
        <div className="rgb-mixer-box" aria-label={label + " RGB 调色器"}>
          <div className="rgb-inputs-grid">
            {channels.map((ch) => (
              <label key={ch.key} className="rgb-num-field">
                <span>{ch.name}</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  aria-label={`${label} ${ch.name} 通道`}
                  value={rgb[ch.key]}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n)) setChannel(ch.key, n);
                  }}
                />
              </label>
            ))}
          </div>

          <div className="rgb-sliders">
            {channels.map((ch) => (
              <div key={ch.key} className="rgb-slider-row">
                <span className="rgb-slider-label">{ch.name}</span>
                <input
                  type="range"
                  min={0}
                  max={255}
                  aria-label={`${label} ${ch.name} 滑块`}
                  value={rgb[ch.key]}
                  style={{ background: ch.gradient }}
                  onChange={(e) => setChannel(ch.key, Number(e.target.value))}
                />
              </div>
            ))}
          </div>

          <div className="rgb-footer-row">
            <span className="rgb-readout">
              rgb({rgb.r}, {rgb.g}, {rgb.b})
            </span>
            <button
              type="button"
              className="rgb-save-btn"
              title="将当前 RGB 调出的颜色收藏到色板"
              onClick={addCurrentToSwatches}
            >
              <Plus size={11.5} />
              收藏色
            </button>
          </div>
        </div>
      )}

      {presets && presets.length > 0 && (
        <div className="swatches">
          {presets.map((color) => {
            const selected = color.toLowerCase() === safeHex;
            return (
              <button
                type="button"
                key={color}
                className={selected ? "is-selected" : undefined}
                title={color.toUpperCase()}
                aria-label={`${label}设为 ${color}`}
                style={{
                  backgroundColor: color,
                  color: isDarkColor(color) ? "#faf9f5" : "#2f2e2b",
                }}
                onClick={() => onChange(color)}
              >
                {selected && <Check size={12} />}
              </button>
            );
          })}
        </div>
      )}

      {customSwatches.length > 0 && (
        <div className="custom-swatches-wrap">
          <div className="custom-swatches-title">我的调色板</div>
          <div className="custom-swatches">
            {customSwatches.map((color) => {
              const selected = color.toLowerCase() === safeHex;
              return (
                <div key={color} className="custom-swatch-chip">
                  <button
                    type="button"
                    className={"swatch-dot" + (selected ? " is-selected" : "")}
                    title={`使用自定义色 ${color.toUpperCase()}`}
                    style={{
                      backgroundColor: color,
                      color: isDarkColor(color) ? "#faf9f5" : "#2f2e2b",
                    }}
                    onClick={() => onChange(color)}
                  >
                    {selected && <Check size={11} />}
                  </button>
                  <button
                    type="button"
                    className="swatch-remove"
                    aria-label={`移除收藏色 ${color}`}
                    onClick={() => removeCustomSwatch(color)}
                  >
                    <X size={9} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
