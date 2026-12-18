import type { QuadrantId, Ring, Technology } from '../../data/radar/types';
import { layoutBlips, RING_BANDS } from './layout';

/**
 * "Orbit" view of the radar: the four rings become a tilted disc floating in
 * space that slowly turns. Each technology is a glowing orb on a light pillar;
 * the pillar's height is its momentum, so accelerating technologies visibly
 * rise above the rest. A sonar ripple runs out from the centre and lights each
 * orb as it passes; hovering an orb draws its dependency constellation.
 *
 * Placement on the disc is the same deterministic layout as the flat chart, so
 * quadrant and ring meaning are unchanged — only the presentation moves.
 */

export interface OrbitOptions {
  items: Technology[];
  ringColor: Record<Ring, string>;
  ringLabel: (r: Ring) => string;
  quadrantName: (q: QuadrantId) => string;
  picks: number[];
  stanceColor: (id: number) => string | null;
  motion: boolean;
  intro: boolean;
  onSelect: (id: number) => void;
}

export interface OrbitHandle {
  destroy: () => void;
}

const W = 760;
const H = 600;
const CX = W / 2;
const CY = 318;
const S = 300; // disc radius in px
const TILT = (62 * Math.PI) / 180; // camera elevation; lower = flatter disc
const SIN_T = Math.sin(TILT);
const COS_T = Math.cos(TILT);
const RIPPLE_MS = 4200;

const HEIGHT: Record<Technology['momentum'], number> = {
  accelerating: 0.34,
  new: 0.24,
  steady: 0.14,
  cooling: 0.06,
};

const QUAD_TINT: Record<QuadrantId, string> = {
  1: '#8b5cf6',
  2: '#06b6d4',
  3: '#10b981',
  4: '#f59e0b',
};

// Quadrant arcs in disc degrees, matching layout.ts.
const QUAD_ARC: Record<QuadrantId, [number, number]> = {
  1: [270, 360],
  2: [0, 90],
  3: [90, 180],
  4: [180, 270],
};

// Yaw survives re-renders (the app redraws on every state change), so the disc
// does not snap back each time a filter or modal changes.
let savedYaw = -0.35;

const svgNS = 'http://www.w3.org/2000/svg';
const make = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const node = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

const easeOut = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

export function mountOrbit(el: HTMLElement, opts: OrbitOptions): OrbitHandle {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const motion = opts.motion && !reduced;
  const intro = opts.intro && !reduced;

  const placed = layoutBlips(opts.items, 0, 0, 1);
  const byId = new Map(opts.items.map((t) => [t.id, t]));

  const wrap = document.createElement('div');
  wrap.className = 'orbit-wrap relative mx-auto w-full max-w-3xl select-none';

  const svg = make('svg', {
    viewBox: `0 0 ${W} ${H}`,
    class: 'w-full touch-pan-y',
    role: 'group',
    'aria-label': 'Technology radar, orbit view. Drag to turn the disc; each orb is a technology.',
  });
  svg.style.cursor = 'grab';

  const defs = make('defs');
  defs.innerHTML = `
    <radialGradient id="orbit-disc" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#a78bfa" stop-opacity="0.22" />
      <stop offset="45%" stop-color="#22d3ee" stop-opacity="0.08" />
      <stop offset="100%" stop-color="#0b1020" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="orbit-core" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.9" />
      <stop offset="30%" stop-color="#c4b5fd" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#7c3aed" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="orbit-orb" cx="35%" cy="30%" r="75%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.35" />
      <stop offset="40%" stop-color="#1b2140" stop-opacity="1" />
      <stop offset="100%" stop-color="#0b0f1f" stop-opacity="1" />
    </radialGradient>
    <filter id="orbit-glow" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="5" />
    </filter>`;
  svg.appendChild(defs);

  // Starfield: deterministic so it does not shimmer between renders.
  const stars = make('g', { 'pointer-events': 'none' });
  for (let i = 1; i <= 90; i++) {
    const a = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const b = Math.abs(Math.sin(i * 78.233) * 12345.6789) % 1;
    stars.appendChild(
      make('circle', {
        cx: (a * W).toFixed(1),
        cy: (b * H).toFixed(1),
        r: (0.3 + a * 0.9).toFixed(2),
        fill: '#fff',
        opacity: (0.15 + b * 0.4).toFixed(2),
        class: i % 3 === 0 ? 'orbit-twinkle' : '',
        style: `animation-delay:${(-b * 4).toFixed(2)}s`,
      })
    );
  }
  svg.appendChild(stars);

  const ground = make('g');
  svg.appendChild(ground);

  // Disc glow + ring ellipses. A ground circle viewed from a fixed elevation is
  // the same ellipse at any yaw, so these never need redrawing.
  const discR = RING_BANDS.hold[1];
  ground.appendChild(make('ellipse', { cx: CX, cy: CY, rx: discR * S * 1.15, ry: discR * S * SIN_T * 1.15, fill: 'url(#orbit-disc)' }));

  const sectorLayer = make('g', { 'pointer-events': 'none' });
  ground.appendChild(sectorLayer);
  const sectors = ([1, 2, 3, 4] as QuadrantId[]).map((q) => {
    const p = make('path', { fill: QUAD_TINT[q], opacity: '0.07' });
    sectorLayer.appendChild(p);
    return { q, p };
  });

  const ringNodes = (Object.keys(RING_BANDS) as Ring[]).map((r, i) => {
    const rr = RING_BANDS[r][1];
    const node = make('ellipse', {
      cx: CX,
      cy: CY,
      rx: (rr * S).toFixed(1),
      ry: (rr * S * SIN_T).toFixed(1),
      fill: 'none',
      stroke: opts.ringColor[r],
      'stroke-opacity': '0.55',
      'stroke-width': '1.2',
      'stroke-dasharray': i === 3 ? '2 6' : '',
      class: 'orbit-ring',
      style: `--i:${i}`,
    });
    ground.appendChild(node);
    return node;
  });

  const axes = make('path', { stroke: '#ffffff', 'stroke-opacity': '0.12', 'stroke-width': '1', fill: 'none' });
  ground.appendChild(axes);

  // Ring names sit on the near rim, so they stay readable while the disc turns.
  for (const r of Object.keys(RING_BANDS) as Ring[]) {
    const [r0, r1] = RING_BANDS[r];
    const t = make('text', {
      x: CX,
      y: (CY + ((r0 + r1) / 2) * S * SIN_T + 3).toFixed(1),
      'text-anchor': 'middle',
      fill: opts.ringColor[r],
      opacity: '0.85',
      style: 'font-size:9.5px;letter-spacing:2.5px;font-weight:600',
      'pointer-events': 'none',
    });
    t.textContent = opts.ringLabel(r).toUpperCase();
    ground.appendChild(t);
  }

  const ripple = make('ellipse', { cx: CX, cy: CY, rx: 0, ry: 0, fill: 'none', stroke: '#67e8f9', 'stroke-width': '1.5', opacity: '0' });
  ground.appendChild(ripple);

  const core = make('circle', { cx: CX, cy: CY, r: 26, fill: 'url(#orbit-core)', class: 'orbit-core', 'pointer-events': 'none' });
  ground.appendChild(core);

  const quadLabels = ([1, 2, 3, 4] as QuadrantId[]).map((q) => {
    const t = make('text', {
      'text-anchor': 'middle',
      fill: QUAD_TINT[q],
      style: 'font-size:11px;letter-spacing:1.5px;font-weight:600',
      'pointer-events': 'none',
    });
    t.textContent = `Q0${q} · ${opts.quadrantName(q).toUpperCase()}`;
    svg.appendChild(t);
    return { q, t };
  });

  const links = make('g', { 'pointer-events': 'none' });
  svg.appendChild(links);

  const orbLayer = make('g');
  svg.appendChild(orbLayer);

  interface Orb {
    tech: Technology;
    dx: number;
    dz: number;
    rad: number; // distance from centre, 0..1
    h: number;
    seed: number;
    g: SVGGElement;
    stem: SVGLineElement;
    shadow: SVGEllipseElement;
    glow: SVGCircleElement;
    body: SVGGElement;
    sx: number;
    sy: number;
    depth: number;
    flash: number;
  }

  const orbs: Orb[] = placed.map(({ tech, x, y }, idx) => {
    const isPick = opts.picks.includes(tech.id);
    const colour = isPick ? '#fbbf24' : opts.ringColor[tech.ring];
    const r = isPick ? 12 : 10;
    const g = make('g', {
      tabindex: '0',
      role: 'button',
      'aria-label': `${tech.name}, ${opts.ringLabel(tech.ring)}, ${tech.momentum}`,
      class: 'orbit-orb',
      'data-id': String(tech.id),
    });
    const title = make('title');
    title.textContent = `${tech.name} · ${opts.ringLabel(tech.ring)}`;
    g.appendChild(title);

    const shadow = make('ellipse', { rx: 7, ry: 7 * SIN_T, fill: colour, opacity: '0.35' });
    const stem = make('line', { stroke: colour, 'stroke-width': '1.2', 'stroke-opacity': '0.55', 'stroke-dasharray': '2 3', class: 'orbit-stem' });
    const body = make('g');
    const glow = make('circle', { r: r + 6, fill: colour, opacity: '0.35', filter: 'url(#orbit-glow)' });
    body.appendChild(glow);
    const stance = opts.stanceColor(tech.id);
    if (stance) body.appendChild(make('circle', { r: r + 4, fill: 'none', stroke: stance, 'stroke-width': '2' }));
    body.appendChild(make('circle', { r, fill: 'url(#orbit-orb)', stroke: colour, 'stroke-width': '2' }));
    const label = make('text', {
      'text-anchor': 'middle',
      dy: '3.5',
      fill: '#fff',
      class: 'font-display',
      style: `font-size:${isPick ? 10 : 9}px;font-weight:600`,
      'pointer-events': 'none',
    });
    label.textContent = String(tech.id);
    body.appendChild(label);
    if (tech.momentum === 'accelerating' || tech.momentum === 'cooling') {
      const up = tech.momentum === 'accelerating';
      const arrow = make('text', {
        x: r + 3,
        y: -r + 2,
        fill: up ? '#34d399' : '#fb7185',
        style: 'font-size:9px',
        class: up ? 'orbit-up' : '',
        'pointer-events': 'none',
      });
      arrow.textContent = up ? '▲' : '▼';
      body.appendChild(arrow);
    }
    if (tech.momentum === 'new') {
      body.appendChild(make('circle', { r: r + 3, fill: 'none', stroke: '#67e8f9', 'stroke-width': '1', class: 'orbit-new' }));
    }

    g.appendChild(shadow);
    g.appendChild(stem);
    g.appendChild(body);
    orbLayer.appendChild(g);

    return {
      tech,
      dx: x,
      dz: y,
      rad: Math.hypot(x, y),
      h: HEIGHT[tech.momentum],
      seed: idx * 1.7,
      g,
      stem,
      shadow,
      glow,
      body,
      sx: 0,
      sy: 0,
      depth: 0,
      flash: 0,
    };
  });

  wrap.appendChild(svg);

  const tip = document.createElement('div');
  tip.className =
    'pointer-events-none absolute z-10 max-w-[240px] -translate-x-1/2 -translate-y-full rounded-xl border border-white/10 bg-ink/90 px-3 py-2 text-xs text-white opacity-0 shadow-xl backdrop-blur transition-opacity';
  wrap.appendChild(tip);

  el.replaceChildren(wrap);

  /* --------------------------------------------------------------- projection */

  let yaw = savedYaw;
  const project = (x: number, z: number, h: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const rx = x * c - z * s;
    const rz = x * s + z * c;
    return { sx: CX + rx * S, sy: CY + rz * S * SIN_T - h * S * COS_T, depth: rz };
  };

  const arcPath = (a0: number, a1: number, rIn: number, rOut: number) => {
    const pts: string[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
      const p = project(Math.cos(a) * rOut, Math.sin(a) * rOut, 0);
      pts.push(`${p.sx.toFixed(1)},${p.sy.toFixed(1)}`);
    }
    for (let i = steps; i >= 0; i--) {
      const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
      const p = project(Math.cos(a) * rIn, Math.sin(a) * rIn, 0);
      pts.push(`${p.sx.toFixed(1)},${p.sy.toFixed(1)}`);
    }
    return `M${pts.join('L')}Z`;
  };

  /* ------------------------------------------------------------ interaction */

  let hovered: Orb | null = null;
  let dragging = false;
  let dragMoved = 0;
  let lastX = 0;
  let velocity = 0;
  let idleSpin = motion;

  const drawLinks = () => {
    links.replaceChildren();
    if (!hovered) return;
    const deps = hovered.tech.dependsOn ?? [];
    const dependents = orbs.filter((o) => o.tech.dependsOn?.includes(hovered!.tech.id));
    const targets = [
      ...deps.map((id) => orbs.find((o) => o.tech.id === id)).filter((o): o is Orb => !!o),
      ...dependents,
    ];
    for (const t of targets) {
      const mx = (hovered.sx + t.sx) / 2;
      const my = Math.min(hovered.sy, t.sy) - 40;
      links.appendChild(
        make('path', {
          d: `M${hovered.sx.toFixed(1)},${hovered.sy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${t.sx.toFixed(1)},${t.sy.toFixed(1)}`,
          fill: 'none',
          stroke: '#fbbf24',
          'stroke-width': '1.5',
          'stroke-opacity': '0.85',
          class: 'orbit-link',
        })
      );
    }
  };

  const setHover = (o: Orb | null) => {
    hovered = o;
    kick();
    wrap.classList.toggle('orbit-focus', !!o);
    const related = new Set<number>();
    if (o) {
      related.add(o.tech.id);
      for (const id of o.tech.dependsOn ?? []) related.add(id);
      for (const other of orbs) if (other.tech.dependsOn?.includes(o.tech.id)) related.add(other.tech.id);
    }
    for (const orb of orbs) orb.g.classList.toggle('is-related', related.has(orb.tech.id));
    if (o) {
      const deps = (o.tech.dependsOn ?? []).map((id) => byId.get(id)?.name).filter(Boolean);
      tip.innerHTML = '';
      const name = document.createElement('div');
      name.className = 'font-semibold';
      name.textContent = `${String(o.tech.id).padStart(2, '0')} · ${o.tech.name}`;
      const meta = document.createElement('div');
      meta.className = 'mt-0.5 text-mist';
      meta.textContent = `${opts.ringLabel(o.tech.ring)} · ${o.tech.momentum} · ${o.tech.timeHorizon}`;
      tip.append(name, meta);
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
    drawLinks();
  };

  for (const orb of orbs) {
    orb.g.addEventListener('pointerenter', () => !dragging && setHover(orb));
    orb.g.addEventListener('pointerleave', () => hovered === orb && setHover(null));
    orb.g.addEventListener('focus', () => setHover(orb));
    orb.g.addEventListener('blur', () => hovered === orb && setHover(null));
    orb.g.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (dragMoved > 5) return;
      opts.onSelect(orb.tech.id);
    });
    orb.g.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        opts.onSelect(orb.tech.id);
      }
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        idleSpin = false;
        yaw += ev.key === 'ArrowLeft' ? -0.12 : 0.12;
      }
    });
  }

  svg.addEventListener('pointerdown', (ev) => {
    dragging = true;
    dragMoved = 0;
    lastX = ev.clientX;
    velocity = 0;
    svg.style.cursor = 'grabbing';
  });
  const onMove = (ev: PointerEvent) => {
    if (!dragging) return;
    const dx = ev.clientX - lastX;
    lastX = ev.clientX;
    dragMoved += Math.abs(dx);
    if (dragMoved > 5) {
      idleSpin = false;
      if (hovered) setHover(null);
    }
    const rect = svg.getBoundingClientRect();
    velocity = (dx / rect.width) * 3.2;
    yaw += velocity;
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    svg.style.cursor = 'grab';
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  svg.addEventListener('pointerleave', () => {
    if (!dragging && motion) idleSpin = true;
  });

  /* ------------------------------------------------------------------ frame */

  const start = performance.now();
  let frame = 0;
  let prev = start;

  const draw = (now: number) => {
    const dt = Math.min(64, now - prev);
    prev = now;
    const t = now - start;

    if (!dragging) {
      if (Math.abs(velocity) > 0.0002) {
        yaw += velocity;
        velocity *= 0.93;
      } else if (idleSpin && !hovered) {
        yaw += dt * 0.00006;
      }
    }
    savedYaw = yaw;

    // Quadrant sectors, dividers and labels turn with the disc.
    for (const { q, p } of sectors) {
      const [a0, a1] = QUAD_ARC[q];
      p.setAttribute('d', arcPath(a0, a1, 0.05, discR));
    }
    let axisD = '';
    for (const a of [0, 90, 180, 270]) {
      const rad = (a * Math.PI) / 180;
      const p0 = project(Math.cos(rad) * 0.05, Math.sin(rad) * 0.05, 0);
      const p1 = project(Math.cos(rad) * discR * 1.05, Math.sin(rad) * discR * 1.05, 0);
      axisD += `M${p0.sx.toFixed(1)},${p0.sy.toFixed(1)}L${p1.sx.toFixed(1)},${p1.sy.toFixed(1)}`;
    }
    axes.setAttribute('d', axisD);
    for (const { q, t: label } of quadLabels) {
      const [a0, a1] = QUAD_ARC[q];
      const mid = (((a0 + a1) / 2) * Math.PI) / 180;
      const p = project(Math.cos(mid) * discR * 1.06, Math.sin(mid) * discR * 1.06, 0);
      // Keep long quadrant names inside the canvas as the disc turns.
      const half = (label.textContent?.length ?? 0) * 3.6;
      label.setAttribute('x', Math.max(half + 6, Math.min(W - half - 6, p.sx)).toFixed(1));
      label.setAttribute('y', (p.sy + (p.depth > 0 ? 16 : -6)).toFixed(1));
      label.setAttribute('opacity', (0.55 + 0.45 * ((p.depth + 1) / 2)).toFixed(2));
    }

    // Sonar ripple travels outward; orbs flash as it reaches their radius.
    let rippleR = -1;
    if (motion) {
      const k = (t % RIPPLE_MS) / RIPPLE_MS;
      rippleR = k * discR;
      ripple.setAttribute('rx', (rippleR * S).toFixed(1));
      ripple.setAttribute('ry', (rippleR * S * SIN_T).toFixed(1));
      ripple.setAttribute('opacity', (0.7 * (1 - k)).toFixed(2));
    }

    for (const orb of orbs) {
      const rise = intro ? easeOut((t - 250 - orb.rad * 900) / 900) : 1;
      const bob = motion ? Math.sin(t / 900 + orb.seed) * 0.012 : 0;
      const h = orb.h * rise + bob;
      const base = project(orb.dx, orb.dz, 0);
      const top = project(orb.dx, orb.dz, h);
      orb.sx = top.sx;
      orb.sy = top.sy;
      orb.depth = top.depth;

      if (rippleR >= 0 && Math.abs(rippleR - orb.rad) < 0.015) orb.flash = 1;
      orb.flash = Math.max(0, orb.flash - dt / 700);

      const scale = (0.82 + 0.22 * ((top.depth + 1) / 2)) * (0.4 + 0.6 * rise);
      orb.shadow.setAttribute('cx', base.sx.toFixed(1));
      orb.shadow.setAttribute('cy', base.sy.toFixed(1));
      orb.stem.setAttribute('x1', base.sx.toFixed(1));
      orb.stem.setAttribute('y1', base.sy.toFixed(1));
      orb.stem.setAttribute('x2', top.sx.toFixed(1));
      orb.stem.setAttribute('y2', top.sy.toFixed(1));
      orb.body.setAttribute('transform', `translate(${top.sx.toFixed(1)},${top.sy.toFixed(1)}) scale(${scale.toFixed(3)})`);
      orb.glow.setAttribute('opacity', (0.25 + orb.flash * 0.6).toFixed(2));
      orb.g.style.opacity = String(Math.min(1, rise * 1.5) * (0.62 + 0.38 * ((top.depth + 1) / 2)));
    }

    // Painter's order: far orbs first.
    const sorted = [...orbs].sort((a, b) => a.depth - b.depth);
    sorted.forEach((o, i) => {
      if (orbLayer.childNodes[i] !== o.g) orbLayer.insertBefore(o.g, orbLayer.childNodes[i] ?? null);
    });

    if (hovered) {
      drawLinks();
      const rect = svg.getBoundingClientRect();
      const wrapRect = wrap.getBoundingClientRect();
      tip.style.left = `${rect.left - wrapRect.left + (hovered.sx / W) * rect.width}px`;
      tip.style.top = `${rect.top - wrapRect.top + (hovered.sy / H) * rect.height - 18}px`;
    }

    if (motion || intro || dragging || Math.abs(velocity) > 0.0002 || t < 2500) {
      frame = requestAnimationFrame(draw);
    } else {
      frame = 0;
    }
  };

  function kick() {
    if (!frame) {
      prev = performance.now();
      frame = requestAnimationFrame(draw);
    }
  }
  svg.addEventListener('pointerdown', kick);
  svg.addEventListener('pointermove', () => hovered && kick());
  svg.addEventListener('keydown', kick);

  if (intro) {
    for (const r of ringNodes) r.classList.add('orbit-intro');
    core.classList.add('orbit-intro');
  }
  frame = requestAnimationFrame(draw);

  return {
    destroy: () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    },
  };
}
