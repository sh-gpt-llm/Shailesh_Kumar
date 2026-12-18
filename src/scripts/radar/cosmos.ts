import type { QuadrantId, Ring, Technology } from '../../data/radar/types';

/**
 * "Tech Cosmos": the radar's data as a deep-space scene. Each quadrant is a
 * nebula; each technology is a star inside it. A star's class shows its ring:
 * Adopt stars blaze white-blue with diffraction spikes at the bright heart of
 * the nebula, Trial stars burn cyan, Assess stars glow amber further out, and
 * Hold stars are faint red embers at the fringe. Momentum is a comet tail:
 * a star falling inward toward adoption trails light behind it, a cooling
 * star drifts outward. New stars flare like a nova.
 *
 * The nebulae are painted once into an offscreen canvas (procedural, seeded,
 * so the sky is the same on every visit); each frame composites that with
 * parallax, twinkling and the interactive stars.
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

const W = 1200;
const H = 760;

interface NebulaSpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  palette: [number, number, number][];
  seed: number;
  tilt: number;
}

// One nebula per quadrant, laid out like a wide-field deep-sky photograph.
const NEBULAE: Record<QuadrantId, NebulaSpec> = {
  1: { cx: 860, cy: 215, rx: 250, ry: 165, tilt: -0.35, seed: 11, palette: [[214, 64, 255], [255, 92, 196], [120, 90, 255], [255, 200, 255]] },
  2: { cx: 900, cy: 555, rx: 245, ry: 160, tilt: 0.3, seed: 23, palette: [[30, 200, 255], [40, 255, 220], [70, 120, 255], [210, 255, 255]] },
  3: { cx: 320, cy: 560, rx: 255, ry: 160, tilt: -0.25, seed: 37, palette: [[40, 230, 150], [190, 255, 90], [20, 170, 200], [240, 255, 210]] },
  4: { cx: 310, cy: 210, rx: 250, ry: 160, tilt: 0.4, seed: 53, palette: [[255, 140, 40], [255, 70, 60], [255, 205, 90], [255, 240, 210]] },
};

const RING_DEPTH: Record<Ring, [number, number]> = {
  adopt: [0.1, 0.36],
  trial: [0.34, 0.56],
  assess: [0.58, 0.8],
  hold: [0.82, 1.02],
};

interface StarLook {
  core: number;
  glow: number;
  spike: number;
  rgb: [number, number, number];
}
const LOOK: Record<Ring, StarLook> = {
  adopt: { core: 3.6, glow: 30, spike: 44, rgb: [225, 238, 255] },
  trial: { core: 3, glow: 20, spike: 24, rgb: [120, 232, 255] },
  assess: { core: 2.6, glow: 15, spike: 12, rgb: [255, 196, 110] },
  hold: { core: 2, glow: 10, spike: 0, rgb: [255, 120, 105] },
};

const TAIL: Record<Technology['momentum'], number> = {
  accelerating: 46,
  new: 0,
  steady: 0,
  cooling: -26,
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

const rgba = ([r, g, b]: [number, number, number], a: number) => `rgba(${r},${g},${b},${a})`;

/* ------------------------------------------------------------ the sky art */

let skyCache: { key: string; canvas: HTMLCanvasElement } | null = null;

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: [number, number, number], a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(rgb, a));
  g.addColorStop(0.45, rgba(rgb, a * 0.45));
  g.addColorStop(1, rgba(rgb, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function paintNebula(ctx: CanvasRenderingContext2D, n: NebulaSpec) {
  const rng = mulberry32(n.seed);
  const pick = () => n.palette[Math.floor(rng() * (n.palette.length - 1))];
  ctx.save();
  ctx.translate(n.cx, n.cy);
  ctx.rotate(n.tilt);
  ctx.globalCompositeOperation = 'lighter';

  // Diffuse halo.
  ctx.save();
  ctx.scale(1, n.ry / n.rx);
  blob(ctx, 0, 0, n.rx * 1.35, n.palette[0], 0.16);
  blob(ctx, n.rx * 0.2, -n.rx * 0.1, n.rx * 0.9, n.palette[2], 0.12);
  ctx.restore();

  // Wispy filaments: random walks of soft glowing gas.
  for (let f = 0; f < 22; f++) {
    let x = (rng() - 0.5) * n.rx * 0.5;
    let y = (rng() - 0.5) * n.ry * 0.5;
    let ang = rng() * Math.PI * 2;
    const steps = 26 + Math.floor(rng() * 24);
    const col = pick();
    for (let s = 0; s < steps; s++) {
      ang += (rng() - 0.5) * 0.7;
      x += Math.cos(ang) * 10;
      y += Math.sin(ang) * 10 * (n.ry / n.rx);
      if ((x * x) / (n.rx * n.rx) + (y * y) / (n.ry * n.ry) > 1.3) break;
      const fall = 1 - Math.min(1, Math.hypot(x / n.rx, y / n.ry));
      blob(ctx, x, y, 14 + rng() * 46, col, 0.035 + fall * 0.06);
    }
  }

  // Luminous heart.
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 2) * n.rx * 0.28;
    blob(ctx, Math.cos(a) * d, Math.sin(a) * d * 0.7, 8 + rng() * 26, n.palette[3], 0.02 + rng() * 0.035);
  }

  // Dark dust lanes carve structure into the gas.
  ctx.globalCompositeOperation = 'source-over';
  for (let lane = 0; lane < 3; lane++) {
    let x = (rng() - 0.5) * n.rx;
    let y = (rng() - 0.5) * n.ry;
    let ang = rng() * Math.PI * 2;
    for (let s = 0; s < 28; s++) {
      ang += (rng() - 0.5) * 0.5;
      x += Math.cos(ang) * 9;
      y += Math.sin(ang) * 6;
      blob(ctx, x, y, 8 + rng() * 26, [4, 5, 14], 0.16 + rng() * 0.12);
    }
  }

  // Dense embedded star field, thickest at the heart.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 520; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 1.7);
    const x = Math.cos(a) * d * n.rx * 1.1;
    const y = Math.sin(a) * d * n.ry * 1.1;
    const br = rng();
    ctx.fillStyle = rgba(br > 0.85 ? n.palette[3] : [255, 255, 255], 0.25 + br * 0.6);
    ctx.fillRect(x, y, br > 0.93 ? 1.6 : 0.9, br > 0.93 ? 1.6 : 0.9);
  }
  ctx.restore();
}

function paintGalaxy(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, tilt: number, squash: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(1, squash);
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 0, 0, size * 1.1, [170, 160, 255], 0.12);
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 260; i++) {
      const t = i / 260;
      const theta = t * Math.PI * 3.2 + arm * Math.PI;
      const r = t * size;
      const jx = (rng() - 0.5) * size * 0.16;
      const jy = (rng() - 0.5) * size * 0.16;
      ctx.fillStyle = rgba(rng() > 0.6 ? [190, 210, 255] : [255, 210, 230], 0.18 + (1 - t) * 0.35);
      ctx.fillRect(Math.cos(theta) * r + jx, Math.sin(theta) * r + jy, 1.1, 1.1);
    }
  }
  blob(ctx, 0, 0, size * 0.28, [255, 240, 220], 0.7);
  ctx.restore();
}

function buildSky(dpr: number): HTMLCanvasElement {
  const key = `${dpr}`;
  if (skyCache?.key === key) return skyCache.canvas;
  const c = document.createElement('canvas');
  // Painted with a margin so parallax never reveals an edge.
  const M = 40;
  c.width = (W + M * 2) * dpr;
  c.height = (H + M * 2) * dpr;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.translate(M, M);

  const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.5, W * 0.8);
  bg.addColorStop(0, '#0b0f26');
  bg.addColorStop(0.6, '#060818');
  bg.addColorStop(1, '#020309');
  ctx.fillStyle = bg;
  ctx.fillRect(-M, -M, W + M * 2, H + M * 2);

  // A faint band of the galactic plane running across the frame.
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.42);
  ctx.scale(1, 0.18);
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 0, 0, W * 0.75, [120, 110, 200], 0.1);
  ctx.restore();

  const rng = mulberry32(7);
  for (let i = 0; i < 1800; i++) {
    const x = rng() * (W + M * 2) - M;
    const y = rng() * (H + M * 2) - M;
    const b = rng();
    const temp = rng();
    const col: [number, number, number] = temp > 0.8 ? [255, 210, 170] : temp > 0.55 ? [190, 215, 255] : [255, 255, 255];
    ctx.fillStyle = rgba(col, 0.15 + b * 0.55);
    const s = b > 0.97 ? 1.7 : b > 0.85 ? 1.15 : 0.7;
    ctx.fillRect(x, y, s, s);
  }

  paintGalaxy(ctx, 610, 110, 46, 0.6, 0.38, 101);
  paintGalaxy(ctx, 590, 690, 30, -0.9, 0.5, 202);
  paintGalaxy(ctx, 1150, 380, 20, 0.2, 0.3, 303);

  for (const q of [1, 2, 3, 4] as QuadrantId[]) paintNebula(ctx, NEBULAE[q]);

  skyCache = { key, canvas: c };
  return c;
}

/* ------------------------------------------------------------- placement */

interface Star {
  tech: Technology;
  x: number;
  y: number;
  look: StarLook;
  seed: number;
  depth: number; // 0 core .. 1 fringe
  dirX: number; // unit vector from the nebula heart outward
  dirY: number;
  btn: HTMLButtonElement;
  sx: number;
  sy: number;
}

function placeStars(items: Technology[]) {
  const placed: { tech: Technology; x: number; y: number; depth: number; dirX: number; dirY: number }[] = [];
  const byQuad = new Map<QuadrantId, Technology[]>();
  for (const t of items) byQuad.set(t.quadrant, [...(byQuad.get(t.quadrant) ?? []), t]);

  for (const [q, list] of byQuad) {
    const n = NEBULAE[q];
    const rng = mulberry32(n.seed * 31);
    const golden = Math.PI * (3 - Math.sqrt(5));
    list.forEach((tech, i) => {
      const [d0, d1] = RING_DEPTH[tech.ring];
      const depth = d0 + (d1 - d0) * (0.25 + rng() * 0.5);
      const ang = i * golden + rng() * 0.6 + q;
      let x = Math.cos(ang) * depth * n.rx;
      let y = Math.sin(ang) * depth * n.ry;
      const c = Math.cos(n.tilt);
      const s = Math.sin(n.tilt);
      [x, y] = [x * c - y * s, x * s + y * c];
      const len = Math.hypot(x, y) || 1;
      placed.push({ tech, x: n.cx + x, y: n.cy + y, depth, dirX: x / len, dirY: y / len });
    });
  }

  // Relax overlaps so stars and their name labels never collide. Each star
  // owns a box covering its glow and its label to the right.
  const labelW = (t: Technology) => Math.min(26, t.name.length) * 6.7 + 30;
  const box = (p: (typeof placed)[number]) => ({ x0: p.x - 12, x1: p.x + labelW(p.tech), y0: p.y - 13, y1: p.y + 13 });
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
        // Separate along the cheaper axis; vertical moves are usually cheaper.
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
      p.x = Math.max(24, Math.min(W - labelW(p.tech) - 8, p.x));
      p.y = Math.max(30, Math.min(H - 24, p.y));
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
  layer.setAttribute('aria-label', 'Tech Cosmos: each nebula is a quadrant, each star a technology. Brighter stars nearer a nebula heart are closer to adoption.');
  stage.appendChild(layer);

  const tip = document.createElement('div');
  tip.className =
    'pointer-events-none absolute z-10 max-w-[260px] -translate-x-1/2 -translate-y-full rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-xs text-white opacity-0 shadow-2xl backdrop-blur transition-opacity';
  stage.appendChild(tip);

  el.replaceChildren(wrap);

  const ctx = canvas.getContext('2d')!;
  const sky = buildSky(dpr);

  const stars: Star[] = placeStars(opts.items).map((p, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cosmos-star absolute -translate-x-1/2 -translate-y-1/2 rounded-full';
    btn.style.width = '34px';
    btn.style.height = '34px';
    btn.setAttribute('aria-label', `${p.tech.name}, ${opts.ringLabel(p.tech.ring)}, ${p.tech.momentum}`);
    layer.appendChild(btn);
    return { ...p, look: LOOK[p.tech.ring], seed: idx * 2.17 + p.tech.id, btn, sx: p.x, sy: p.y };
  });

  /* ------------------------------------------------------------- sizing */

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
  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;

  const momentumWord: Record<Technology['momentum'], string> = {
    accelerating: 'falling inward fast, toward adoption',
    new: 'new this edition',
    steady: 'holding its place',
    cooling: 'drifting outward',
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
      meta.textContent = `${opts.quadrantName(s.tech.quadrant)} · ${opts.ringLabel(s.tech.ring)} · ${momentumWord[s.tech.momentum]}`;
      tip.append(name, meta);
      const deps = (s.tech.dependsOn ?? []).map((id) => byId.get(id)?.name).filter(Boolean);
      if (deps.length) {
        const d = document.createElement('div');
        d.className = 'mt-1 text-amber-300';
        d.textContent = `Builds on: ${deps.join(', ')}`;
        tip.appendChild(d);
      }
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

  stage.addEventListener('pointermove', (ev) => {
    const rect = stage.getBoundingClientRect();
    tx = ((ev.clientX - rect.left) / rect.width - 0.5) * 2;
    ty = ((ev.clientY - rect.top) / rect.height - 0.5) * 2;
    kick();
  });
  stage.addEventListener('pointerleave', () => {
    tx = 0;
    ty = 0;
    kick();
  });

  /* ------------------------------------------------------------- drawing */

  const related = (s: Star | null) => {
    const set = new Set<number>();
    if (!s) return set;
    set.add(s.tech.id);
    for (const id of s.tech.dependsOn ?? []) set.add(id);
    for (const o of stars) if (o.tech.dependsOn?.includes(s.tech.id)) set.add(o.tech.id);
    return set;
  };

  const drawSpikes = (x: number, y: number, len: number, rgb: [number, number, number], a: number, rot: number) => {
    if (len <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    // Six long spikes and two short ones, like a space-telescope photograph.
    const spikes: [number, number][] = [
      [0, 1],
      [Math.PI / 3, 1],
      [(2 * Math.PI) / 3, 1],
      [Math.PI / 2, 0.45],
    ];
    for (const [ang, k] of spikes) {
      const L = len * k;
      const g = ctx.createLinearGradient(-L * Math.cos(ang), -L * Math.sin(ang), L * Math.cos(ang), L * Math.sin(ang));
      g.addColorStop(0, rgba(rgb, 0));
      g.addColorStop(0.5, rgba(rgb, a));
      g.addColorStop(1, rgba(rgb, 0));
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-L * Math.cos(ang), -L * Math.sin(ang));
      ctx.lineTo(L * Math.cos(ang), L * Math.sin(ang));
      ctx.stroke();
    }
    ctx.restore();
  };

  const start = performance.now();
  let frame = 0;
  let shooting: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  let nextShot = start + 2500;

  const draw = (now: number) => {
    frame = 0;
    const t = now - start;
    const ease = motion ? 0.06 : 1;
    px += (tx - px) * ease;
    py += (ty - py) * ease;
    const drift = motion ? Math.sin(t / 9000) * 6 : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

    // Intro: the sky fades up from black, then the stars ignite heart-first.
    const skyIn = intro ? Math.min(1, t / 1200) : 1;

    // Far layer: the painted sky, moving least.
    const M = 40;
    const breathe = motion ? 1 + Math.sin(t / 5200) * 0.006 : 1;
    ctx.save();
    ctx.globalAlpha = skyIn;
    ctx.translate(W / 2, H / 2);
    ctx.scale(breathe, breathe);
    ctx.translate(-W / 2, -H / 2);
    ctx.drawImage(sky, -M - px * 10 + drift, -M - py * 8, W + M * 2, H + M * 2);
    ctx.restore();
    // Readability scrim: keeps the colour but lowers its brightness so stars
    // and names always sit on a dark enough field.
    ctx.fillStyle = `rgba(3,4,12,${0.4 * skyIn})`;
    ctx.fillRect(0, 0, W, H);

    // Twinkling foreground stars.
    if (motion) {
      const rng = mulberry32(99);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 90; i++) {
        const x = rng() * W - px * 18;
        const y = rng() * H - py * 14;
        const tw = 0.5 + 0.5 * Math.sin(t / (500 + rng() * 900) + i);
        ctx.fillStyle = `rgba(255,255,255,${(0.15 + tw * 0.6) * skyIn})`;
        ctx.fillRect(x, y, 1.3, 1.3);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // Shooting star, now and then.
    if (motion) {
      if (!shooting && now > nextShot) {
        const r = Math.random();
        shooting = { x: 100 + r * 900, y: 20 + r * 120, vx: 0.55, vy: 0.22, life: 1 };
        nextShot = now + 7000 + Math.random() * 9000;
      }
      if (shooting) {
        shooting.x += shooting.vx * 16;
        shooting.y += shooting.vy * 16;
        shooting.life -= 0.02;
        const g = ctx.createLinearGradient(shooting.x, shooting.y, shooting.x - 140, shooting.y - 56);
        g.addColorStop(0, `rgba(255,255,255,${shooting.life})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(shooting.x, shooting.y);
        ctx.lineTo(shooting.x - 140, shooting.y - 56);
        ctx.stroke();
        if (shooting.life <= 0) shooting = null;
      }
    }

    // Nebula names.
    for (const q of [1, 2, 3, 4] as QuadrantId[]) {
      const n = NEBULAE[q];
      const lx = n.cx - px * 14;
      const ly = (q === 1 || q === 4 ? n.cy - n.ry - 4 : n.cy + n.ry + 24) - py * 10;
      ctx.save();
      ctx.globalAlpha = 0.9 * skyIn;
      ctx.textAlign = 'center';
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = rgba(n.palette[3], 0.75);
      ctx.fillText(opts.quadrantCode(q).split('').join(' '), lx, ly - 16);
      ctx.font = '700 15px ui-sans-serif, system-ui, sans-serif';
      const title = opts.quadrantName(q).toUpperCase().split('').join('\u200a');
      ctx.shadowColor = 'rgba(0,0,0,0.95)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillText(title, lx, ly);
      ctx.fillStyle = rgba(n.palette[3], 1);
      ctx.shadowColor = rgba(n.palette[0], 0.9);
      ctx.shadowBlur = 14;
      ctx.fillText(opts.quadrantName(q).toUpperCase().split('').join('\u200a'), lx, ly);
      ctx.restore();
    }

    // Near layer: the technology stars, moving most.
    const rel = related(hovered);
    const focus = !!hovered;

    // Constellation lines to what the hovered star builds on.
    if (hovered) {
      for (const o of stars) {
        if (o === hovered || !rel.has(o.tech.id)) continue;
        const dash = (t / 40) % 16;
        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -dash;
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
        ctx.shadowColor = 'rgba(253, 224, 71, 0.9)';
        ctx.shadowBlur = 8;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(hovered.sx, hovered.sy);
        ctx.lineTo(o.sx, o.sy);
        ctx.stroke();
        ctx.restore();
      }
    }

    // A dark seat under every star separates it from the bright gas behind.
    for (const s of stars) {
      const ignite = intro ? Math.max(0, Math.min(1, (t - 600 - s.depth * 1400) / 700)) : 1;
      const sx = s.x - px * 22;
      const sy = s.y - py * 16;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, s.look.core + 14);
      g.addColorStop(0, `rgba(2,3,10,${0.85 * ignite})`);
      g.addColorStop(0.55, `rgba(2,3,10,${0.6 * ignite})`);
      g.addColorStop(1, 'rgba(2,3,10,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, s.look.core + 14, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const s of stars) {
      const ignite = intro ? Math.max(0, Math.min(1, (t - 600 - s.depth * 1400) / 700)) : 1;
      const tw = motion ? 0.88 + 0.12 * Math.sin(t / (700 + (s.seed % 5) * 160) + s.seed) : 1;
      const dim = focus && !rel.has(s.tech.id) ? 0.25 : 1;
      const boost = hovered === s ? 1.35 : 1;
      const k = ignite * dim;
      const sx = s.x - px * 22;
      const sy = s.y - py * 16;
      s.sx = sx;
      s.sy = sy;
      const { rgb, core, glow, spike } = s.look;
      const isPick = opts.picks.includes(s.tech.id);

      // Comet tail: momentum toward (or away from) the nebula heart.
      const tail = TAIL[s.tech.momentum];
      if (tail !== 0 && k > 0) {
        const dir = tail > 0 ? 1 : -1;
        const L = Math.abs(tail) * (motion ? 0.9 + 0.1 * Math.sin(t / 600 + s.seed) : 1);
        const ex = sx + s.dirX * L * dir;
        const ey = sy + s.dirY * L * dir;
        const tc: [number, number, number] = tail > 0 ? [140, 255, 210] : [255, 120, 140];
        const g = ctx.createLinearGradient(sx, sy, ex, ey);
        g.addColorStop(0, rgba(tc, 0.75 * k));
        g.addColorStop(1, rgba(tc, 0));
        ctx.strokeStyle = g;
        ctx.lineCap = 'round';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }

      // Nova flare for new stars.
      if (s.tech.momentum === 'new' && k > 0) {
        const phase = motion ? ((t + s.seed * 300) % 2600) / 2600 : 0.35;
        ctx.strokeStyle = rgba([150, 240, 255], (1 - phase) * 0.7 * k);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, 6 + phase * 22, 0, Math.PI * 2);
        ctx.stroke();
      }

      blob(ctx, sx, sy, glow * tw * boost, rgb, 0.45 * k);
      drawSpikes(sx, sy, spike * tw * boost, rgb, 0.9 * k, 0.12);

      if (isPick && k > 0) {
        drawSpikes(sx, sy, 16 * boost, [255, 214, 102], 0.9 * k, Math.PI / 4);
      }
    }
    ctx.globalCompositeOperation = 'source-over';

    // Crisp star cores: a white centre with a ring in the star's class colour.
    for (const s of stars) {
      const ignite = intro ? Math.max(0, Math.min(1, (t - 600 - s.depth * 1400) / 700)) : 1;
      const dim = focus && !rel.has(s.tech.id) ? 0.3 : 1;
      const boost = hovered === s ? 1.35 : 1;
      const r = (s.look.core + 1.2) * boost;
      ctx.globalAlpha = ignite * dim;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.sx, s.sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(s.look.rgb, 1);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.sx, s.sy, r + 2.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Stance rings and labels.
    for (const s of stars) {
      const ignite = intro ? Math.max(0, Math.min(1, (t - 900 - s.depth * 1400) / 700)) : 1;
      const dim = focus && !rel.has(s.tech.id) ? 0.25 : 1;
      const stance = opts.stanceColor(s.tech.id);
      if (stance) {
        ctx.strokeStyle = stance;
        ctx.globalAlpha = 0.9 * ignite * dim;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(s.sx, s.sy, s.look.core + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (opts.showNames || hovered === s) {
        const name = s.tech.name.length > 26 ? `${s.tech.name.slice(0, 25).trimEnd()}…` : s.tech.name;
        ctx.save();
        ctx.globalAlpha = ignite * (hovered === s ? 1 : dim);
        ctx.font = `${hovered === s ? 600 : 500} 12px ui-sans-serif, system-ui, sans-serif`;
        // Each name sits on its own dark pill so it reads on any part of the sky.
        const tw = ctx.measureText(name).width;
        const bx = s.sx + 11;
        const by = s.sy - 10;
        ctx.fillStyle = 'rgba(5,7,18,0.82)';
        ctx.strokeStyle = hovered === s ? 'rgba(253,224,71,0.8)' : rgba(s.look.rgb, 0.35);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + 12, 20, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(name, bx + 6, s.sy + 4.2);
        ctx.restore();
      }
      // Keep the accessible hit target on top of the star.
      s.btn.style.left = `${(s.sx / W) * 100}%`;
      s.btn.style.top = `${(s.sy / H) * 100}%`;
    }

    if (hovered) {
      tip.style.left = `${(hovered.sx / W) * 100}%`;
      tip.style.top = `calc(${(hovered.sy / H) * 100}% - 22px)`;
    }

    const settling = Math.abs(tx - px) > 0.002 || Math.abs(ty - py) > 0.002;
    if (motion || (intro && t < 3500) || settling || hovered) frame = requestAnimationFrame(draw);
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
