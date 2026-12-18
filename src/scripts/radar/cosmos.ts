import type { QuadrantId, Ring, Technology } from '../../data/radar/types';

/**
 * "Tech Horizon": the radar's data as a calm night sky. Each quadrant is a soft
 * glow of colour; each technology is a star inside it. Star size and colour
 * show its ring (Adopt is the largest and brightest, at the heart of its
 * glow; Hold is small and dim at the edge). Momentum, picks and new entries
 * sit as small marks on the name label, so the sky itself stays quiet.
 * The only motion is a slow, gentle breathing of the stars.
 */

export interface CosmosOptions {
  items: Technology[];
  ringLabel: (r: Ring) => string;
  quadrantName: (q: QuadrantId) => string;
  quadrantCode: (q: QuadrantId) => string;
  picks: number[];
  stanceColor: (id: number) => string | null;
  motion: boolean;
  intro: boolean;
  showNames: boolean;
  onSelect: (id: number) => void;
}

export interface CosmosHandle {
  destroy: () => void;
}

type RGB = [number, number, number];

const W = 1200;
const H = 760;

interface Region {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rgb: RGB;
  seed: number;
}

const REGIONS: Record<QuadrantId, Region> = {
  4: { cx: 310, cy: 215, rx: 250, ry: 165, rgb: [251, 146, 60], seed: 53 },
  1: { cx: 870, cy: 215, rx: 250, ry: 165, rgb: [167, 139, 250], seed: 11 },
  3: { cx: 320, cy: 555, rx: 250, ry: 160, rgb: [52, 211, 153], seed: 37 },
  2: { cx: 890, cy: 555, rx: 250, ry: 160, rgb: [56, 189, 248], seed: 23 },
};

const RING_DEPTH: Record<Ring, [number, number]> = {
  adopt: [0.1, 0.36],
  trial: [0.36, 0.58],
  assess: [0.58, 0.8],
  hold: [0.8, 1.0],
};

const LOOK: Record<Ring, { r: number; glow: number; rgb: RGB; alpha: number }> = {
  adopt: { r: 5, glow: 18, rgb: [240, 245, 255], alpha: 1 },
  trial: { r: 4, glow: 13, rgb: [125, 211, 252], alpha: 1 },
  assess: { r: 3.3, glow: 10, rgb: [252, 211, 77], alpha: 0.95 },
  hold: { r: 2.6, glow: 7, rgb: [248, 113, 113], alpha: 0.8 },
};

const MOMENTUM_MARK: Record<Technology['momentum'], { glyph: string; color: string } | null> = {
  accelerating: { glyph: '▲', color: '#34d399' },
  cooling: { glyph: '▼', color: '#fb7185' },
  new: { glyph: '●', color: '#67e8f9' },
  steady: null,
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rgba = ([r, g, b]: RGB, a: number) => `rgba(${r},${g},${b},${a})`;

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: RGB, a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(rgb, a));
  g.addColorStop(1, rgba(rgb, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/* --------------------------------------------------------------- the sky */

let skyCache: { key: number; canvas: HTMLCanvasElement } | null = null;

function buildSky(dpr: number): HTMLCanvasElement {
  if (skyCache?.key === dpr) return skyCache.canvas;
  const c = document.createElement('canvas');
  c.width = W * dpr;
  c.height = H * dpr;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#070a1a');
  bg.addColorStop(1, '#04060f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // One soft, low-contrast glow per quadrant.
  for (const q of [1, 2, 3, 4] as QuadrantId[]) {
    const n = REGIONS[q];
    ctx.save();
    ctx.translate(n.cx, n.cy);
    ctx.scale(1, n.ry / n.rx);
    glow(ctx, 0, 0, n.rx * 1.15, n.rgb, 0.2);
    glow(ctx, 0, 0, n.rx * 0.5, n.rgb, 0.07);
    ctx.restore();
  }

  // Sparse background stars.
  const rng = mulberry32(7);
  for (let i = 0; i < 420; i++) {
    const b = rng();
    ctx.fillStyle = `rgba(255,255,255,${0.12 + b * 0.35})`;
    const s = b > 0.95 ? 1.4 : 0.8;
    ctx.fillRect(rng() * W, rng() * H, s, s);
  }

  skyCache = { key: dpr, canvas: c };
  return c;
}

/* ------------------------------------------------------------- placement */

interface Star {
  tech: Technology;
  x: number;
  y: number;
  seed: number;
  depth: number;
  btn: HTMLButtonElement;
}

const labelWidth = (t: Technology) => Math.min(26, t.name.length) * 6.7 + 44;

function placeStars(items: Technology[]) {
  const placed: { tech: Technology; x: number; y: number; depth: number }[] = [];
  const byQuad = new Map<QuadrantId, Technology[]>();
  for (const t of items) byQuad.set(t.quadrant, [...(byQuad.get(t.quadrant) ?? []), t]);

  for (const [q, list] of byQuad) {
    const n = REGIONS[q];
    const rng = mulberry32(n.seed * 31);
    const golden = Math.PI * (3 - Math.sqrt(5));
    list.forEach((tech, i) => {
      const [d0, d1] = RING_DEPTH[tech.ring];
      const depth = d0 + (d1 - d0) * (0.25 + rng() * 0.5);
      const ang = i * golden + rng() * 0.6 + q;
      placed.push({ tech, x: n.cx + Math.cos(ang) * depth * n.rx - 40, y: n.cy + Math.sin(ang) * depth * n.ry, depth });
    });
  }

  // Relax overlaps so stars and name labels never collide.
  const box = (p: (typeof placed)[number]) => ({ x0: p.x - 12, x1: p.x + labelWidth(p.tech), y0: p.y - 14, y1: p.y + 14 });
  for (let iter = 0; iter < 300; iter++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        const A = box(a);
        const B = box(b);
        const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
        const oy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (oy < ox * 0.9) {
          const d = (oy / 2 + 0.5) * (a.y <= b.y ? 1 : -1);
          a.y -= d;
          b.y += d;
        } else {
          const d = (ox / 2 + 0.5) * (a.x <= b.x ? 1 : -1);
          a.x -= d;
          b.x += d;
        }
      }
    }
    for (const p of placed) {
      p.x = Math.max(24, Math.min(W - labelWidth(p.tech) - 8, p.x));
      p.y = Math.max(56, Math.min(H - 30, p.y));
    }
    if (!moved) break;
  }
  return placed;
}

/* ------------------------------------------------------------------ mount */

export function mountCosmos(el: HTMLElement, opts: CosmosOptions): CosmosHandle {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const motion = opts.motion && !reduced;
  const intro = opts.intro && !reduced;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const byId = new Map(opts.items.map((t) => [t.id, t]));

  const wrap = document.createElement('div');
  wrap.className = 'cosmos-wrap relative w-full overflow-x-auto rounded-2xl';
  const stage = document.createElement('div');
  stage.className = 'relative min-w-[760px] overflow-hidden rounded-2xl';
  stage.style.aspectRatio = `${W} / ${H}`;
  wrap.appendChild(stage);

  const canvas = document.createElement('canvas');
  canvas.className = 'absolute inset-0 h-full w-full';
  canvas.setAttribute('aria-hidden', 'true');
  stage.appendChild(canvas);

  const layer = document.createElement('div');
  layer.className = 'absolute inset-0';
  layer.setAttribute('role', 'group');
  layer.setAttribute('aria-label', 'Tech Horizon: one region per quadrant, one star per technology. Bigger, brighter stars nearer the centre of a region are closer to adoption.');
  stage.appendChild(layer);

  const tip = document.createElement('div');
  tip.className =
    'pointer-events-none absolute z-10 max-w-[260px] -translate-x-1/2 -translate-y-full rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-xs text-white opacity-0 shadow-2xl transition-opacity';
  stage.appendChild(tip);

  el.replaceChildren(wrap);

  const ctx = canvas.getContext('2d')!;
  const sky = buildSky(dpr);

  const stars: Star[] = placeStars(opts.items).map((p, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cosmos-star absolute -translate-y-1/2 rounded-full';
    btn.style.left = `${((p.x - 12) / W) * 100}%`;
    btn.style.top = `${(p.y / H) * 100}%`;
    btn.style.width = `${((labelWidth(p.tech) + 12) / W) * 100}%`;
    btn.style.height = `${(26 / H) * 100}%`;
    btn.setAttribute('aria-label', `${p.tech.name}, ${opts.ringLabel(p.tech.ring)}, ${p.tech.momentum}`);
    layer.appendChild(btn);
    return { ...p, seed: idx * 2.17 + p.tech.id, btn };
  });

  let scale = 1;
  const resize = () => {
    const rect = stage.getBoundingClientRect();
    scale = rect.width / W;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    kick();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stage);

  /* -------------------------------------------------------- interaction */

  let hovered: Star | null = null;
  const momentumWord: Record<Technology['momentum'], string> = {
    accelerating: 'accelerating',
    new: 'new this edition',
    steady: 'steady',
    cooling: 'cooling',
  };

  const setHover = (s: Star | null) => {
    hovered = s;
    if (s) {
      tip.replaceChildren();
      const name = document.createElement('div');
      name.className = 'font-semibold';
      name.textContent = `${String(s.tech.id).padStart(2, '0')} · ${s.tech.name}`;
      const meta = document.createElement('div');
      meta.className = 'mt-0.5 text-slate-300';
      meta.textContent = `${opts.ringLabel(s.tech.ring)} · ${momentumWord[s.tech.momentum]} · ${s.tech.timeHorizon}`;
      tip.append(name, meta);
      const deps = (s.tech.dependsOn ?? []).map((id) => byId.get(id)?.name).filter(Boolean);
      if (deps.length) {
        const d = document.createElement('div');
        d.className = 'mt-1 text-amber-300';
        d.textContent = `Builds on: ${deps.join(', ')}`;
        tip.appendChild(d);
      }
      tip.style.left = `${(s.x / W) * 100}%`;
      tip.style.top = `calc(${(s.y / H) * 100}% - 16px)`;
      tip.style.opacity = '1';
    } else {
      tip.style.opacity = '0';
    }
    kick();
  };

  for (const s of stars) {
    s.btn.addEventListener('pointerenter', () => setHover(s));
    s.btn.addEventListener('pointerleave', () => hovered === s && setHover(null));
    s.btn.addEventListener('focus', () => setHover(s));
    s.btn.addEventListener('blur', () => hovered === s && setHover(null));
    s.btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      opts.onSelect(s.tech.id);
    });
  }

  const related = (s: Star | null) => {
    const set = new Set<number>();
    if (!s) return set;
    set.add(s.tech.id);
    for (const id of s.tech.dependsOn ?? []) set.add(id);
    for (const o of stars) if (o.tech.dependsOn?.includes(s.tech.id)) set.add(o.tech.id);
    return set;
  };

  /* ------------------------------------------------------------- drawing */

  const start = performance.now();
  let frame = 0;
  let lastPaint = 0;

  const draw = (now: number) => {
    frame = 0;
    const t = now - start;
    // The breathing is slow, so ~30fps is plenty and kinder to batteries.
    if (motion && now - lastPaint < 32 && !(intro && t < 1600)) {
      frame = requestAnimationFrame(draw);
      return;
    }
    lastPaint = now;

    const fade = intro ? Math.min(1, t / 900) : 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.globalAlpha = fade;
    ctx.drawImage(sky, 0, 0, W, H);
    ctx.globalAlpha = 1;

    // Region names.
    for (const q of [1, 2, 3, 4] as QuadrantId[]) {
      const n = REGIONS[q];
      const top = q === 1 || q === 4;
      const ly = top ? 30 : H - 14;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.textAlign = 'center';
      ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
      const text = `${opts.quadrantCode(q)}  ·  ${opts.quadrantName(q).toUpperCase()}`;
      ctx.fillStyle = rgba(n.rgb, 1);
      ctx.fillText(text, n.cx, ly);
      ctx.restore();
    }

    const rel = related(hovered);
    const focus = !!hovered;

    // Thin lines to what the hovered technology builds on.
    if (hovered) {
      ctx.save();
      ctx.strokeStyle = 'rgba(253,224,71,0.7)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      for (const o of stars) {
        if (o === hovered || !rel.has(o.tech.id)) continue;
        ctx.beginPath();
        ctx.moveTo(hovered.x, hovered.y);
        ctx.lineTo(o.x, o.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const s of stars) {
      const look = LOOK[s.tech.ring];
      const appear = intro ? Math.max(0, Math.min(1, (t - 300 - s.depth * 700) / 600)) : 1;
      const dim = focus && !rel.has(s.tech.id) ? 0.28 : 1;
      const breathe = motion ? 0.85 + 0.15 * Math.sin(t / 1800 + s.seed) : 1;
      const big = hovered === s ? 1.3 : 1;
      const a = appear * dim;

      glow(ctx, s.x, s.y, look.glow * breathe * big, look.rgb, 0.35 * a * look.alpha);
      ctx.globalAlpha = a * look.alpha;
      ctx.fillStyle = rgba(look.rgb, 1);
      ctx.beginPath();
      ctx.arc(s.x, s.y, look.r * big, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      const stance = opts.stanceColor(s.tech.id);
      if (stance) {
        ctx.globalAlpha = a;
        ctx.strokeStyle = stance;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, look.r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (opts.showNames || hovered === s) {
        const label = s.tech.name.length > 26 ? `${s.tech.name.slice(0, 25).trimEnd()}…` : s.tech.name;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = `${hovered === s ? 600 : 500} 12px ui-sans-serif, system-ui, sans-serif`;
        const mark = MOMENTUM_MARK[s.tech.momentum];
        const pick = opts.picks.includes(s.tech.id);
        const tw = ctx.measureText(label).width;
        const extra = (mark ? 13 : 0) + (pick ? 13 : 0);
        const bx = s.x + 11;
        const by = s.y - 10;
        ctx.fillStyle = 'rgba(8,11,24,0.88)';
        ctx.strokeStyle = hovered === s ? 'rgba(253,224,71,0.8)' : 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + 14 + extra, 20, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(label, bx + 7, s.y + 4.2);
        let gx = bx + 7 + tw + 5;
        if (mark) {
          ctx.font = '9px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = mark.color;
          ctx.fillText(mark.glyph, gx, s.y + 3.5);
          gx += 13;
        }
        if (pick) {
          ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = '#fbbf24';
          ctx.fillText('★', gx, s.y + 4);
        }
        ctx.restore();
      }
    }

    if (motion || (intro && t < 1800)) frame = requestAnimationFrame(draw);
  };

  function kick() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  resize();

  return {
    destroy: () => {
      if (frame) cancelAnimationFrame(frame);
      frame = -1;
      ro.disconnect();
    },
  };
}
