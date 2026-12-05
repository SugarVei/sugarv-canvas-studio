// Canvas drawings from SugarV’s Agent Loading States. Motion reference by Ben Louis:
// https://x.com/BenLouisX/status/2126367954958696514
import type { AgentLoadingState } from "./states";

interface Animation {
  duration: number;
  draw(ctx: CanvasRenderingContext2D, seconds: number, progress: number): void;
}

export const animations = new Map<AgentLoadingState, Animation>();

function register(id: AgentLoadingState, duration: number, draw: Animation["draw"]) {
  animations.set(id, { duration, draw });
}

const clamp = (value: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, value));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (value: number) => { const v = clamp(value); return v * v * (3 - 2 * v); };

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color = '#fff') {
  if (r <= 0) return;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = color; ctx.fill();
}
function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, width: number, color = '#fff') {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
}
function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, width: number, color = '#fff') {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
}

(() => {
  const ink = '#1c1b1e';
  const tint = (low: number, high: number, amount: number) => {
    const v = Math.round(mix(low, high, clamp(amount)));
    return `rgb(${v},${v},${v + (v < 200 ? 2 : 0)})`;
  };
  function interpolate(keys: number[][], t: number) {
    let i = 0;
    while (i + 2 < keys.length && t > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1];
    return mix(a[1], b[1], smooth(clamp((t - a[0]) / (b[0] - a[0]))));
  }
  function drawText(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string) {
    ctx.fillStyle = color;
    ctx.font = `650 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(value);
    ctx.fillText(value, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  }

  register('coding', 1.34, (ctx, t) => {
    for (let i = 0; i < 3; i++) {
      const local = (t + 1.34 + 0.19 - i * 0.16) % 1.34;
      const bounce = Math.sin(Math.PI * clamp(local / 0.44)) ** 2;
      dot(ctx, 72 + i * 28, 92 - 13.4 * bounce, 9.7 + 1.15 * bounce,
        tint(109, 255, bounce));
    }
  });

  const scanPoints = [[5, 0], [4, 0], [3, 0], [2, 0], [1, 0],
    [1, 1], [2, 1], [2, 2], [3, 2]];
  register('searching', 3.72, (ctx, t) => {
    const s = clamp(t / 2.18) * (scanPoints.length - 1);
    const i = Math.min(scanPoints.length - 2, Math.floor(s));
    const weight = smooth(s - i);
    const sx = mix(scanPoints[i][0], scanPoints[i + 1][0], weight);
    const sy = mix(scanPoints[i][1], scanPoints[i + 1][1], weight);
    const lock = smooth(clamp((t - 2.49) / 0.12));
    const release = 1 - smooth(clamp((t - 3.46) / 0.22));
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 6; col++) {
        const dist = Math.hypot(col - sx, row - sy);
        const bright = Math.exp(-dist * dist * 2.4) * release;
        const target = row === 2 && col === 3;
        const level = mix(87, 62, lock * release);
        const radius = 3.7 + bright * (target ? 3.8 + lock * 2.3 : 3.8);
        dot(ctx, 39 + col * 24.4, 50 + row * 24.1,
          radius, tint(level, 255, bright));
      }
    }
    if (lock > 0 && release > 0) {
      const b = t - 2.49;
      const radius = interpolate([[0,7],[0.115,23],[0.21,18.5],[0.31,19.4],[1.3,19.4]], b);
      ctx.globalAlpha *= lock * release;
      ring(ctx, 112.2, 98.2, radius, 6.6, '#fff');
    }
  });

  const words = [
    [29, 62, 62], [72, 95, 62], [104, 141, 62], [151, 171, 62],
    [29, 55, 93.5], [65, 106, 93.5], [115, 134, 93.5], [143, 171, 93.5],
    [29, 70, 125], [80, 106, 125]
  ];
  const beats = [0.15, 0.42, 0.68, 0.94, 1.36, 1.63, 1.88, 2.14, 2.55, 2.82];
  const wordCenter = (i: number) => (words[i][0] + words[i][1]) / 2;
  register('reading', 3.55, (ctx, t) => {
    let index = 0;
    while (index < beats.length - 1 && t >= beats[index + 1]) index++;
    const clear = smooth(clamp((t - 3.14) / 0.24));
    words.forEach(([left, right, y], i) => {
      const bright = smooth(clamp((t - beats[i]) / 0.055)) * (1 - clear);
      line(ctx, left + 3.9, y, right - 3.9, y, 7.8, tint(81, 245, bright));
    });
    let x = wordCenter(index), y = words[index][2] - 13;
    if (t < beats[0]) {
      x += (1 - smooth(t / beats[0])) * 13;
      y -= 13 * (1 - smooth(t / beats[0]));
    } else if (index < words.length - 1) {
      const ratio = clamp((t - beats[index]) / (beats[index + 1] - beats[index]));
      const next = index + 1;
      x = mix(x, wordCenter(next), ratio);
      y = mix(y, words[next][2] - 13, ratio)
        - Math.sin(Math.PI * ratio) * (words[index][2] === words[next][2] ? 14 : 18);
    } else {
      y -= Math.sin(Math.PI * clamp((t - beats[index]) / 0.39)) * 7;
    }
    ctx.globalAlpha *= (1 - clear);
    dot(ctx, x, y, 7.3);
  });

  register('planning', 2.98, (ctx, t) => {
    const lengths = [159, 141, 171];
    for (let i = 0; i < 3; i++) {
      const y = 47.2 + i * 39.2;
      const appear = smooth(clamp((t - i * 0.115) / 0.27));
      const reset = 1 - smooth(clamp((t - 2.73 - i * 0.025) / 0.19));
      const active = smooth(clamp((t - 0.44 - i * 0.51) / 0.1));
      const done = smooth(clamp((t - 0.76 - i * 0.51) / 0.15));
      if (appear * reset <= 0) continue;
      ctx.save();
      ctx.globalAlpha *= appear * reset;
      ring(ctx, 46.2, y, 13.65, 5.1, tint(124, 255, active));
      if (active > 0) dot(ctx, 46.2, y, mix(5.55, 15.8, done) * active);
      const right = mix(73.5, lengths[i] - 4.8, appear);
      line(ctx, 72, y, right, y, 9.7, tint(123, 244, active * (1 - done)));
      if (done > 0) {
        ctx.globalAlpha *= done;
        ctx.beginPath();
        ctx.moveTo(40.9, y);
        ctx.lineTo(44.9, y + 4.1);
        ctx.lineTo(52.4, y - 4.1);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 4.25;
        ctx.stroke();
      }
      ctx.restore();
    }
  });

  const prices = [48,52,46,49,44,47,43,45,41,39];
  const priceStops = [[0,0],[0.27,0],[0.47,2.4],[0.78,6.7],[0.99,8.1],[1.24,9],[3.24,9]];
  register('price-checking', 3.24, (ctx, t) => {
    const scroll = interpolate(priceStops, t);
    const settled = smooth(clamp((t - 1.35) / 0.3));
    const fade = 1 - smooth(clamp((t - 3) / 0.24));
    ctx.save();
    ctx.beginPath();
    ctx.rect(15, 17, 170, 133);
    ctx.clip();
    for (let i = -1; i <= prices.length; i++) {
      const distance = scroll - i;
      if (Math.abs(distance) >= 1.7) continue;
      const value = i < 0 ? 46 : i === prices.length ? 48 : prices[i];
      const proximity = Math.min(1, Math.abs(distance));
      const center = 94 + distance * 45.8;
      const lower = i === prices.length - 2 ? 1 - settled : 1;
      const size = mix(48.5, 31.5, proximity);
      const opacity = (1 - clamp((Math.abs(distance) - 1) / 0.7))
        * mix(1, 0.61, proximity) * fade * lower;
      ctx.save();
      ctx.globalAlpha *= opacity;
      drawText(ctx, '$' + value, 100, center, size, '#fff');
      if (i === prices.length && settled > 0) {
        const width = ctx.measureText('$' + value).width * 0.57;
        line(ctx, 100 - width, center, 100 - width + width * 2 * settled, center, 2.6, '#fff');
      }
      ctx.restore();
    }
    ctx.restore();
  });

  function rollingDigit(ctx: CanvasRenderingContext2D, pos: number, x: number) {
    const step = 44.2;
    const current = Math.floor(pos);
    for (let n = current - 1; n <= current + 1; n++) {
      const d = Math.abs(n - pos);
      if (d >= 1) continue;
      const y = 86.5 + (n - pos) * step;
      ctx.save();
      ctx.globalAlpha *= 1 - smooth(clamp((d - 0.82) / 0.18));
      drawText(ctx, String((n % 10 + 10) % 10), x, y, 43, '#fff');
      ctx.restore();
    }
  }
  register('calculating', 3.7, (ctx, t) => {
    ring(ctx, 100, 86.4, 47.4, 7.4);
    const tens = interpolate([[0,1],[0.28,2],[1.25,2],[1.85,6],[3.08,6],[3.70,11]], t);
    const ones = interpolate([[0,5],[0.28,7],[1.18,7],[1.82,14],[3.08,14],[3.70,15]], t);
    ctx.save();
    ctx.beginPath();
    ctx.arc(100, 86.4, 39.7, 0, Math.PI * 2);
    ctx.clip();
    rollingDigit(ctx, tens, 86.0);
    rollingDigit(ctx, ones, 114.0);
    ctx.restore();
  });

  register('browsing', 1.0, (ctx, t) => {
    const advance = interpolate([[0,0],[0.35,0],[0.51,1.025],[0.56,1.04],[0.68,1],[1,1]], t);
    for (let n = -3; n <= 3; n++) {
      const x = 100 + (n - advance) * 41.2;
      if (x < -6 || x > 206) continue;
      const distance = Math.abs(x - 100);
      const emphasis = 1 - smooth(clamp(distance / 27));
      const base = mix(149, 80, clamp(distance / 105));
      dot(ctx, x, 86.2, 4.85 + 6.5 * emphasis, tint(base, 255, emphasis));
    }
    ring(ctx, 100, 86.2, 26.1, 7.9);
  });
})();

(() => {
  const tau = Math.PI * 2;
  const ink = '#fff';
  const shade = (value: number) => {
    const channel = Math.round(value);
    return 'rgb(' + [channel, channel, channel].join(',') + ')';
  };

  function pill(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number, color: string, stroke = 0) {
    if (width <= 0 || height <= 0) return;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
    if (stroke) {
      ctx.lineWidth = stroke;
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  const days = [
    [60.8, 58.5], [80.5, 58.5], [119.8, 77.3],
    [100.1, 114.6], [139.4, 96.1]
  ];
  register('booking', 3.25, (ctx, t) => {
    const step = .35;
    const offset = .035;
    const clock = Math.max(0, t - offset);
    const index = Math.min(3, Math.floor(clock / step));
    const u = smooth(clamp((clock - index * step) / .244));
    const [ax, ay] = days[index];
    const [bx, by] = days[index + 1];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 7; col++) {
        if ((row === 0 && col === 0) || (row === 3 && col === 6)) continue;
        const x = 41.2 + 19.65 * col;
        const y = 58.5 + 18.7 * row;
        let glow = 0;
        for (let k = 0; k < 4; k++) {
          if (Math.abs(days[k][0] - x) > 2 || Math.abs(days[k][1] - y) > 2) continue;
          glow = Math.max(0, 1 - Math.max(0, clock - k * step) / .82);
        }
        dot(ctx, x, y, 4.05, shade(91 + 60 * glow));
      }
    }
    const end = 1 - smooth(clamp((t - 3.05) / .2));
    ctx.save();
    ctx.globalAlpha *= end;
    dot(ctx, mix(ax, bx, u), mix(ay, by, u) - 18.4 * Math.sin(Math.PI * u), 7.35);
    const pulse = t - 1.37;
    if (pulse > 0) {
      const reveal = clamp(pulse / .115);
      const bounce = pulse < .3 ? Math.sin(Math.PI * clamp(pulse / .3)) * 2.2 : 0;
      ring(ctx, 139.4, 96.1, mix(7.8, 13.65, smooth(reveal)) + bounce, 4.35);
    }
    ctx.restore();
  });

  register('on-hold', 1.28, (ctx, t) => {
    ring(ctx, 71.8, 86.4, 29.8, 8.1);
    dot(ctx, 71.8, 86.4, 10.75);
    [50.1, 64.2, 79.9].forEach((radius, i) => {
      const phase = (t - i * .163 + 1.28) % 1.28;
      const pulse = phase < .64 ? Math.pow(Math.sin(Math.PI * phase / .64), 1.6) : 0;
      ctx.beginPath();
      ctx.arc(71.8, 86.4, radius, -.628, .628);
      ctx.strokeStyle = shade(82 + pulse * 165);
      ctx.lineWidth = 7;
      ctx.stroke();
    });
  });

  const words = [
    [28.7, 58.55, 37.4], [77.5, 58.55, 48.7], [137.5, 58.55, 29.7],
    [28.7, 86.65, 26.0], [66.5, 86.65, 55.7], [133.4, 86.65, 33.8],
    [28.7, 114.65, 45.7], [85.3, 114.65, 26]
  ];
  register('writing', 4.08, (ctx, t) => {
    const position = Math.max(0, (t - .11) / .244);
    const active = Math.min(words.length - 1, Math.floor(position));
    let caretX = 35, caretY = words[0][1];
    ctx.save();
    ctx.globalAlpha *= 1 - smooth(clamp((t - 3.90) / .18));
    for (let i = 0; i <= active; i++) {
      const [x, y, width] = words[i];
      const fraction = i < active ? 1 : smooth(clamp((position - i) / .85));
      const w = width * fraction;
      pill(ctx, x, y - 5.6, w, 11.2, 5.6, '#ededed');
      if (i === active) {
        caretX = x + w + 6.7;
        caretY = y;
      }
    }
    const blink = t < 2.12 ? 1 : clamp((Math.cos((t - 2.12) * tau / .84) + .55) * 3);
    if (blink > 0) {
      ctx.globalAlpha *= blink;
      line(ctx, caretX, caretY - 16.1, caretX, caretY + 16.1, 6.1);
    }
    ctx.restore();
  });

  register('sending', 1.91, (ctx, t) => {
    const travel = smooth(clamp((t - .29) / .49));
    const landed = smooth(clamp((t - .82) / .12));
    const reset = smooth(clamp((t - 1.66) / .18));
    const left = 1 - smooth(clamp(t / .29)) + reset;
    const right = landed * (1 - reset);
    const bounce = Math.sin(Math.PI * clamp((t - .82) / .36));
    ring(ctx, 55.4, 94.15, 22.9, 6.65, shade(124 + 131 * clamp(left)));
    ring(ctx, 144.9, 94.15, 22.9 + right * bounce * 3, 6.65 + right * .7, shade(124 + 131 * right));
    const at = (f: number): [number, number] => [55.4 + 89.5 * f, 94.15 - 37.5 * Math.sin(Math.PI * f)];
    for (let k = 4; k > 0; k--) {
      const trail = smooth(clamp((t - k * .025 - .29) / .49));
      if (Math.abs(travel - trail) < .008) continue;
      ctx.save();
      ctx.globalAlpha *= .48 * (1 - k / 5);
      dot(ctx, ...at(trail), 8.6 - k * 1.2);
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha *= 1 - reset;
    dot(ctx, ...at(travel), 8.95);
    ctx.restore();
    if (reset) dot(ctx, 55.4, 94.15, 8.95 * reset);
  });

  register('listening', 2.84, (ctx, t) => {
    const morph = smooth(clamp((t - .20) / .32)) * (1 - smooth(clamp((t - 1.81) / .33)));
    const cx = 100, cy = 86.4;
    const amplitude = smooth(clamp((t - .50) / .16)) * (1 - smooth(clamp((t - 1.58) / .23)));
    const heights = [0, 1, 2, 3, 4].map(i => {
      const motion = 12 * Math.sin((t - .48) * 12.6 - i * 1.36)
        + 5 * Math.sin((t - .48) * 18.9 + i * 2.11);
      return 17.5 + amplitude * (motion + (i % 2 ? 1 : 0));
    });
    if (morph < .001) {
      ring(ctx, cx, cy, 39.15, 7.45);
      dot(ctx, cx, cy, 12.05);
      return;
    }
    const quarters = [
      [5 * Math.PI / 4, 3 * Math.PI / 4, 0],
      [5 * Math.PI / 4, 7 * Math.PI / 4, 1],
      [3 * Math.PI / 4, Math.PI / 4, 3],
      [-Math.PI / 4, Math.PI / 4, 4]
    ];
    quarters.forEach(([start, end, slot]) => {
      const direction = Math.sign(end - start);
      const trim = .13 * Math.sin(morph * Math.PI);
      const from = start + direction * trim;
      const to = end - direction * trim;
      const xBar = cx + (slot - 2) * 16.95;
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) {
        const q = i / 18;
        const a = mix(from, to, q);
        const x = mix(cx + 39.15 * Math.cos(a), xBar, morph);
        const y = mix(cy + 39.15 * Math.sin(a), cy + mix(-heights[slot], heights[slot], q), morph);
        if (!i) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = mix(7.45, 8.65, morph);
      ctx.stroke();
    });
    const half = Math.max(0.001, heights[2] * morph);
    line(ctx, cx, cy - half, cx, cy + half, mix(24.1, 8.65, morph));
  });

  register('comparing', 2.35, (ctx, t) => {
    const offset = 15.15 * Math.sin(t * tau / 2.35 + .16);
    [[60.7, -offset], [139.2, offset]].forEach(([x, dy]) => {
      const y = 86.1 + dy;
      dot(ctx, x, y, 11.25);
      ctx.beginPath();
      ctx.moveTo(x - 25.45, y + 6.7);
      ctx.quadraticCurveTo(x, y + 27.8, x + 25.45, y + 6.7);
      ctx.lineWidth = 6.2;
      ctx.strokeStyle = ink;
      ctx.stroke();
    });
  });

  register('filling-a-form', 3.94, (ctx, t) => {
    const progress = Math.max(0, (t - .09) / .604);
    const complete = progress >= 3;
    const fade = 1 - smooth(clamp((t - 3.70) / .24));
    const rows = [39.6, 73.35, 107.0];
    const lengths = [79.4, 101.7, 60.4];
    rows.forEach((y, i) => {
      const selected = !complete && Math.floor(progress) === i;
      const filled = smooth(clamp((progress - i) / .91)) * fade;
      pill(ctx, 28.55, y - 12.15, 142.8, 24.3, 8.7, selected ? '#fafafa' : '#68686a', selected ? 4.5 : 3.75);
      const w = lengths[i] * filled;
      pill(ctx, 37.9, y - 3.9, w, 7.8, 3.9, '#ececee');
      if (selected) line(ctx, 40.2 + w, y - 7.3, 40.2 + w, y + 7.3, 2.2);
    });
    const pressed = smooth(clamp((progress - 3.03) / .36)) * fade;
    pill(ctx, 115.1, 128.3, 56.4, 20.6, 10.3, shade(mix(75, 245, pressed)));
    line(ctx, 132.4, 138.6, 154.2, 138.6, 5.4, shade(mix(133, 31, pressed)));
  });
})();

(() => {
  const cx = 100;
  const cy = 86.5;
  const tau = Math.PI * 2;
  const shade = (value: number) => {
    const n = Math.round(value);
    return 'rgb(' + n + ',' + n + ',' + n + ')';
  };
  const easeBetween = (value: number, start: number, end: number) => smooth(clamp((value - start) / (end - start)));

  function arc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, width: number, start: number, end: number, color: string) {
    if (end - start <= 0.001) return;
    ctx.beginPath();
    ctx.arc(x, y, radius, start, end);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  register('waiting', 3.8, (ctx, t) => {
    const half = 49;
    const startY = cy - half;
    const endY = cy + half;
    const drain = easeBetween(t, .32, 2.68);
    const flight = easeBetween(t, 3.04, 3.49);

    ring(ctx, cx, cy, 23.5, 7.3);
    if (t >= 3.04) {
      const angle = Math.PI * (.5 + flight);
      dot(ctx, cx + Math.cos(angle) * half, cy + Math.sin(angle) * half, 9.1);
      return;
    }

    // The fine stream grows down the axis, then its tail follows the last drop.
    for (let i = 0; i < 12; i++) {
      const progress = (i + (t * 4.5 % 1)) / 10;
      if (progress > 1) continue;
      const edgeIn = easeBetween(t - progress * .44, .22, .32);
      const edgeOut = 1 - easeBetween(t - progress * .44, 2.11, 2.23);
      const radius = 3.05 * edgeIn * edgeOut;
      if (radius > .12) dot(ctx, cx, mix(startY, endY, progress), radius, '#eee');
    }
    if (drain < .999) dot(ctx, cx, startY, 9.1 * Math.sqrt(1 - drain));
    if (drain > .001) dot(ctx, cx, endY, 9.1 * Math.sqrt(drain));
  });

  register('uploading', 3.5, (ctx, t) => {
    // Each completed step lifts the payload and adds an arc on both sides.
    const checkpoints = [.10, .58, 1.06, 1.54, 2.02];
    let level = .12;
    for (const start of checkpoints) level += .176 * easeBetween(t, start, start + .12);
    const release = easeBetween(t, 2.02, 2.25);
    const reset = easeBetween(t, 2.98, 3.35);
    const ballY = mix(mix(cy + 26, cy - 26, (level - .12) / .88), cy, release);
    const pulse = Math.sin(Math.PI * easeBetween(t, 2.03, 2.43));
    const radius = 39.5 + 2.7 * pulse;
    ring(ctx, cx, cy, radius, 7.3, '#424144');
    const visibleLevel = mix(level, .12, reset);
    arc(ctx, cx, cy, radius, 7.3,
      Math.PI * .5 - Math.PI * visibleLevel,
      Math.PI * .5 + Math.PI * visibleLevel, '#fff');
    dot(ctx, cx, mix(ballY, cy + 26, reset), 9.55);
  });

  register('summarizing', 2.95, (ctx, t) => {
    const compress = easeBetween(t, .72, 1.38) * (1 - easeBetween(t, 2.32, 2.9));
    const compact = easeBetween(compress, .83, 1);
    const left = mix(26, 39, compress);
    const lengths = [139, 114, 146, 99, 124];
    for (let i = 0; i < lengths.length; i++) {
      const y = cy + (i - 2) * 22.4 * (1 - compress);
      const lum = i === 2 ? mix(96, 254, easeBetween(compress, .03, .5)) : 94;
      line(ctx, left, y, left + mix(lengths[i], 86, compress), y,
        i === 2 ? mix(7.3, 9, compact) : 7.3, shade(lum));
    }
    // The bright condensed stroke stays above all converging document lines.
    const lum = mix(96, 254, easeBetween(compress, .03, .5));
    line(ctx, left, cy, left + mix(lengths[2], 86, compress), cy,
      mix(7.3, 9, compact), shade(lum));
    if (compact > .01) dot(ctx, mix(136, 142, compact), cy, 9.55 * compact);
  });

  // Sample the rounded route once for both the travelling dot and its trace.
  const route: [number, number][] = [[37, 137.5]];
  function straight(x: number, y: number) { route.push([x, y]); }
  function corner(qx: number, qy: number, endX: number, endY: number) {
    const [x, y] = route[route.length - 1];
    for (let k = 1; k <= 16; k++) {
      const f = k / 16;
      const g = 1 - f;
      route.push([g*g*x + 2*g*f*qx + f*f*endX, g*g*y + 2*g*f*qy + f*f*endY]);
    }
  }
  straight(37, 115);
  corner(37, 100, 52, 100);
  straight(92, 100);
  corner(108, 100, 108, 84);
  straight(108, 71);
  corner(108, 55, 124, 55);
  straight(131, 55);
  const visibleRoute = route.length - 1;
  straight(149, 55);
  const distances = [0];
  for (let i = 1; i < route.length; i++) {
    distances.push(distances[i-1] + Math.hypot(route[i][0]-route[i-1][0], route[i][1]-route[i-1][1]));
  }
  function plotRoute(ctx: CanvasRenderingContext2D, target: number, ink: string) {
    ctx.beginPath();
    ctx.moveTo(...route[0]);
    let point = route[0];
    for (let i = 1; i < route.length; i++) {
      const u = clamp((target - distances[i-1]) / (distances[i] - distances[i-1]));
      point = [mix(route[i-1][0], route[i][0], u), mix(route[i-1][1], route[i][1], u)];
      if (i <= visibleRoute) ctx.lineTo(...point);
      if (target <= distances[i]) break;
    }
    ctx.lineWidth = 7.3;
    ctx.strokeStyle = ink;
    ctx.stroke();
    return point;
  }

  register('navigating', 4.15, (ctx, t) => {
    const progress = easeBetween(t, .68, 2.29);
    const fade = easeBetween(t, 3.58, 3.95);
    const base = shade(mix(72, 150, fade * (1 - fade)));
    const length = distances[distances.length - 1];
    plotRoute(ctx, length, base);
    const point = plotRoute(ctx, length * progress, shade(mix(250, 72, fade)));
    const arrival = easeBetween(t, 2.28, 2.48) * (1 - fade);
    ring(ctx, 149, 55, 17.2 + Math.sin(arrival * Math.PI) * 1.7, 6.5, shade(mix(126, 254, arrival)));
    if (fade < .995) dot(ctx, point[0], point[1], 8.9 * (1 - fade));
    if (fade > .92) dot(ctx, 37, 137.5, 8.9 * easeBetween(fade, .92, 1));
  });

  register('thinking', 2.04, (ctx, t, p) => {
    const breath = .5 - .5 * Math.cos(tau * p);
    const radius = mix(32.5, 47.9, breath);
    if (breath > .005) {
      const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius + 31);
      halo.addColorStop(0, 'rgba(255,255,255,' + (.095 * breath) + ')');
      halo.addColorStop(.56, 'rgba(255,255,255,' + (.058 * breath) + ')');
      halo.addColorStop(.88, 'rgba(255,255,255,' + (.017 * breath) + ')');
      halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(cx - radius - 31, cy - radius - 31, radius * 2 + 62, radius * 2 + 62);
    }
    ring(ctx, cx, cy, radius, mix(8.1, 7.5, breath));
    dot(ctx, cx, cy, mix(12.6, 10.9, breath));
  });

  register('checking', 3.8, (ctx, t) => {
    const progress = easeBetween(t, .3, 1.37);
    const reset = easeBetween(t, 3.04, 3.55);
    ring(ctx, cx, cy, 37.8, 7.35, '#424144');
    const intensity = Math.round(mix(255, 66, reset));
    if (progress > .001) arc(ctx, cx, cy, 37.8, 7.35,
      -Math.PI / 2, -Math.PI / 2 + tau * progress, shade(intensity));
    const ball = 1 - easeBetween(t, 1.57, 1.77) + easeBetween(t, 3.14, 3.5);
    if (ball > .005) dot(ctx, cx, cy, 12 * ball);
    const tick = easeBetween(t, 1.76, 2.04) * (1 - easeBetween(t, 3.03, 3.24));
    if (tick > .001) {
      const a: [number, number] = [83.5, 87], b = [95.2, 98.4], c = [117.8, 74.8];
      const first = clamp(tick / .33);
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(mix(a[0], b[0], first), mix(a[1], b[1], first));
      if (tick > .33) {
        const last = (tick - .33) / .67;
        ctx.lineTo(mix(b[0], c[0], last), mix(b[1], c[1], last));
      }
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 7.8;
      ctx.stroke();
    }
  });
})();
