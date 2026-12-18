import type { QuadrantId, Ring, Technology } from '../../data/radar/types';

/**
 * "Tech Horizon" river: the radar's data drawn as a current flowing left to
 * right, from Hold to Adopt. Each quadrant is a stream; each technology floats
 * in the zone it sits in today. Its wake shows momentum: a long trailing wake
 * means it is moving fast toward adoption, a wake on the other side means it
 * is drifting back. Hovering a technology draws what it builds on.
 */

export interface RiverOptions {
  items: Technology[];
  ringColor: Record<Ring, string>;
  ringLabel: (r: Ring) => string;
  quadrantName: (q: QuadrantId) => string;
  quadrantCode: (q: QuadrantId) => string;
  picks: number[];
  stanceColor: (id: number) => string | null;
  motion: boolean;
  intro: boolean;
  onSelect: (id: number) => void;
}

export interface RiverHandle {
  destroy: () => void;
}

const W = 1000;
const TOP = 58;
const LANE_H = 150;
const LEFT = 128;
const RIGHT = 990;
const ZONES: Ring[] = ['hold', 'assess', 'trial', 'adopt'];
const ZONE_W = (RIGHT - LEFT) / ZONES.length;
const LANES: QuadrantId[] = [1, 2, 3, 4];
const H = TOP + LANE_H * LANES.length + 34;

const LANE_TINT: Record<QuadrantId, string> = {
  1: '#8b5cf6',
  2: '#06b6d4',
  3: '#10b981',
  4: '#f59e0b',
};

// Horizontal offset inside a zone: the further right, the closer to the next zone.
const DRIFT: Record<Technology['momentum'], number> = {
  cooling: 14,
  steady: 30,
  new: 38,
  accelerating: 56,
};

// Wake length in px; negative means the wake trails on the right (drifting back).
const WAKE: Record<Technology['momentum'], number> = {
  accelerating: 54,
  new: 30,
  steady: 16,
  cooling: -26,
};

const svgNS = 'http://www.w3.org/2000/svg';
const make = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const node = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

const easeOut = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const laneTop = (q: QuadrantId) => TOP + LANES.indexOf(q) * LANE_H;
const zoneLeft = (r: Ring) => LEFT + ZONES.indexOf(r) * ZONE_W;

export function mountRiver(el: HTMLElement, opts: RiverOptions): RiverHandle {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const motion = opts.motion && !reduced;
  const intro = opts.intro && !reduced;
  const byId = new Map(opts.items.map((t) => [t.id, t]));

  const wrap = document.createElement('div');
  wrap.className = `river-wrap relative w-full overflow-x-auto${motion ? '' : ' river-paused'}`;
  const inner = document.createElement('div');
  inner.className = 'relative min-w-[760px]';
  wrap.appendChild(inner);

  const svg = make('svg', {
    viewBox: `0 0 ${W} ${H}`,
    class: 'w-full select-none',
    role: 'group',
    'aria-label': 'Tech Horizon: technologies flowing from Hold toward Adopt, one stream per quadrant.',
  });

  const defs = make('defs');
  defs.innerHTML = `
    <linearGradient id="river-bed" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#64748b" stop-opacity="0.05" />
      <stop offset="55%" stop-color="#22d3ee" stop-opacity="0.06" />
      <stop offset="100%" stop-color="#a78bfa" stop-opacity="0.2" />
    </linearGradient>
    <linearGradient id="river-shore" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#a78bfa" stop-opacity="0" />
      <stop offset="100%" stop-color="#c4b5fd" stop-opacity="0.55" />
    </linearGradient>
    <linearGradient id="river-wake-fwd" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0%" stop-color="#34d399" stop-opacity="0.75" />
      <stop offset="100%" stop-color="#34d399" stop-opacity="0" />
    </linearGradient>
    <linearGradient id="river-wake-back" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#fb7185" stop-opacity="0.7" />
      <stop offset="100%" stop-color="#fb7185" stop-opacity="0" />
    </linearGradient>
    <radialGradient id="river-stone" cx="35%" cy="30%" r="75%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.35" />
      <stop offset="45%" stop-color="#1b2140" />
      <stop offset="100%" stop-color="#0b0f1f" />
    </radialGradient>
    <filter id="river-glow" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="4" />
    </filter>`;
  svg.appendChild(defs);

  /* -------------------------------------------------------------- the bed */

  svg.appendChild(make('rect', { x: LEFT, y: TOP, width: RIGHT - LEFT, height: LANE_H * 4, rx: 18, fill: 'url(#river-bed)' }));
  svg.appendChild(make('rect', { x: RIGHT - 70, y: TOP, width: 70, height: LANE_H * 4, fill: 'url(#river-shore)', class: 'river-shore', rx: 18 }));

  // Zone headers and weirs.
  ZONES.forEach((r, i) => {
    const x = zoneLeft(r);
    if (i > 0) {
      svg.appendChild(
        make('line', { x1: x, y1: TOP - 6, x2: x, y2: TOP + LANE_H * 4 + 6, stroke: '#ffffff', 'stroke-opacity': '0.12', 'stroke-dasharray': '3 6' })
      );
    }
    const label = make('text', {
      x: x + ZONE_W / 2,
      y: TOP - 22,
      'text-anchor': 'middle',
      fill: opts.ringColor[r],
      style: 'font-size:12px;letter-spacing:3px;font-weight:700',
    });
    label.textContent = opts.ringLabel(r).toUpperCase();
    svg.appendChild(label);
  });
  const flowHint = make('text', { x: RIGHT, y: H - 10, 'text-anchor': 'end', fill: '#94a3b8', style: 'font-size:10.5px;letter-spacing:1.5px' });
  flowHint.textContent = 'THE CURRENT FLOWS TOWARD ADOPTION  →';
  svg.appendChild(flowHint);

  // Streams: one per quadrant, with animated current lines.
  const currents = make('g', { 'pointer-events': 'none' });
  svg.appendChild(currents);
  for (const q of LANES) {
    const y0 = laneTop(q);
    if (q !== 1) {
      svg.appendChild(make('line', { x1: LEFT + 10, y1: y0, x2: RIGHT - 10, y2: y0, stroke: '#ffffff', 'stroke-opacity': '0.06' }));
    }
    for (let k = 0; k < 4; k++) {
      const yy = y0 + 22 + k * ((LANE_H - 44) / 3);
      const amp = 4 + ((k + q) % 3) * 2;
      const len = 120 + k * 24;
      let d = `M${LEFT},${yy}`;
      for (let x = LEFT; x <= RIGHT; x += len / 2) {
        const dir = ((x - LEFT) / (len / 2)) % 2 === 0 ? -1 : 1;
        d += ` Q${x + len / 4},${yy + amp * dir} ${x + len / 2},${yy}`;
      }
      currents.appendChild(
        make('path', {
          d,
          fill: 'none',
          stroke: LANE_TINT[q],
          'stroke-opacity': (0.16 + k * 0.03).toFixed(2),
          'stroke-width': '1.2',
          'stroke-linecap': 'round',
          class: 'river-current',
          style: `--dur:${(7 + k * 1.7 + q).toFixed(1)}s`,
        })
      );
    }
    // Lane name, split onto two lines at "&".
    const [l1, l2] = opts.quadrantName(q).split(/\s*&\s*/);
    const name = make('text', { x: LEFT - 14, y: y0 + LANE_H / 2 - 8, 'text-anchor': 'end', fill: LANE_TINT[q], style: 'font-size:12px;font-weight:600' });
    const code = make('tspan', { x: LEFT - 14, dy: '-0.9em', fill: '#94a3b8', style: 'font-size:10px;letter-spacing:2px' });
    code.textContent = opts.quadrantCode(q);
    const t1 = make('tspan', { x: LEFT - 14, dy: '1.5em' });
    t1.textContent = l2 ? `${l1} &` : l1;
    name.append(code, t1);
    if (l2) {
      const t2 = make('tspan', { x: LEFT - 14, dy: '1.25em' });
      t2.textContent = l2;
      name.appendChild(t2);
    }
    svg.appendChild(name);
  }

  // Drifting particles carried by the current.
  const particleLayer = make('g', { 'pointer-events': 'none' });
  svg.appendChild(particleLayer);
  const particles = Array.from({ length: motion ? 70 : 0 }, (_, i) => {
    const a = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const b = Math.abs(Math.sin(i * 78.233) * 12345.6789) % 1;
    const q = LANES[i % 4];
    const node = make('circle', { r: (0.8 + a * 1.4).toFixed(2), fill: LANE_TINT[q], opacity: (0.25 + b * 0.5).toFixed(2) });
    particleLayer.appendChild(node);
    return { node, x: LEFT + a * (RIGHT - LEFT), y: laneTop(q) + 10 + b * (LANE_H - 20), speed: 0.025 + a * 0.05, seed: i };
  });

  const links = make('g', { 'pointer-events': 'none' });
  svg.appendChild(links);
  const stoneLayer = make('g');
  svg.appendChild(stoneLayer);

  /* ---------------------------------------------------------- technologies */

  interface Stone {
    tech: Technology;
    x: number;
    y: number;
    seed: number;
    g: SVGGElement;
    delay: number;
    cx: number;
    cy: number;
  }

  const buckets = new Map<string, Technology[]>();
  for (const t of opts.items) {
    const key = `${t.quadrant}-${t.ring}`;
    buckets.set(key, [...(buckets.get(key) ?? []), t]);
  }

  const stones: Stone[] = [];
  for (const bucket of buckets.values()) {
    const n = bucket.length;
    bucket.forEach((tech, i) => {
      const top = laneTop(tech.quadrant);
      const y = top + (LANE_H * (i + 1)) / (n + 1);
      const x = zoneLeft(tech.ring) + DRIFT[tech.momentum] + (i % 2) * 6;
      stones.push({ tech, x, y, seed: tech.id * 1.37, g: null as unknown as SVGGElement, delay: 0, cx: x, cy: y });
    });
  }

  for (const s of stones) {
    const { tech } = s;
    const isPick = opts.picks.includes(tech.id);
    const colour = isPick ? '#fbbf24' : opts.ringColor[tech.ring];
    const r = isPick ? 11.5 : 10;
    const g = make('g', {
      tabindex: '0',
      role: 'button',
      class: 'river-stone',
      'aria-label': `${tech.name}, ${opts.ringLabel(tech.ring)}, ${tech.momentum}`,
    });
    const title = make('title');
    title.textContent = `${tech.name} · ${opts.ringLabel(tech.ring)}`;
    g.appendChild(title);

    const wake = WAKE[tech.momentum];
    if (wake > 0) {
      g.appendChild(make('path', { d: `M${-r + 2},-6 L${-r - wake},0 L${-r + 2},6 Z`, fill: 'url(#river-wake-fwd)', class: 'river-wake' }));
    } else {
      g.appendChild(make('path', { d: `M${r - 2},-6 L${r - wake},0 L${r - 2},6 Z`, fill: 'url(#river-wake-back)', class: 'river-wake' }));
    }
    g.appendChild(make('circle', { r: r + 5, fill: colour, opacity: '0.3', filter: 'url(#river-glow)', class: 'river-aura' }));
    const stance = opts.stanceColor(tech.id);
    if (stance) g.appendChild(make('circle', { r: r + 4, fill: 'none', stroke: stance, 'stroke-width': '2' }));
    if (tech.momentum === 'new') g.appendChild(make('circle', { r: r + 3, fill: 'none', stroke: '#67e8f9', 'stroke-width': '1', class: 'river-new' }));
    g.appendChild(make('circle', { r, fill: 'url(#river-stone)', stroke: colour, 'stroke-width': '2' }));
    const num = make('text', { 'text-anchor': 'middle', dy: '3.5', fill: '#fff', class: 'font-display', style: 'font-size:9px;font-weight:600', 'pointer-events': 'none' });
    num.textContent = String(tech.id);
    g.appendChild(num);
    const label = make('text', { x: r + 7, dy: '4', fill: '#e2e8f0', style: 'font-size:11px', 'pointer-events': 'none', class: 'river-label' });
    label.textContent = truncate(tech.name, 24);
    g.appendChild(label);
    if (isPick) {
      const star = make('text', { x: -r - 2, y: -r + 1, fill: '#fbbf24', style: 'font-size:9px', 'pointer-events': 'none' });
      star.textContent = '★';
      g.appendChild(star);
    }

    stoneLayer.appendChild(g);
    s.g = g;
    // Intro: everything is carried in on the current, upstream first.
    s.delay = 150 + (s.x - LEFT) * 0.9 + (tech.id % 5) * 40;
  }

  inner.appendChild(svg);

  const tip = document.createElement('div');
  tip.className =
    'pointer-events-none absolute z-10 max-w-[260px] -translate-x-1/2 -translate-y-full rounded-xl border border-white/10 bg-ink/90 px-3 py-2 text-xs text-white opacity-0 shadow-xl backdrop-blur transition-opacity';
  inner.appendChild(tip);

  el.replaceChildren(wrap);

  /* ------------------------------------------------------------ interaction */

  let hovered: Stone | null = null;

  const momentumWord: Record<Technology['momentum'], string> = {
    accelerating: 'moving fast toward adoption',
    new: 'new this edition',
    steady: 'holding its place',
    cooling: 'drifting back',
  };

  const drawLinks = () => {
    links.replaceChildren();
    if (!hovered) return;
    const h = hovered;
    const related = stones.filter((o) => h.tech.dependsOn?.includes(o.tech.id) || o.tech.dependsOn?.includes(h.tech.id));
    for (const o of related) {
      const mx = (h.cx + o.cx) / 2;
      const my = Math.min(h.cy, o.cy) - 30 - Math.abs(h.cx - o.cx) * 0.08;
      links.appendChild(
        make('path', {
          d: `M${h.cx.toFixed(1)},${h.cy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${o.cx.toFixed(1)},${o.cy.toFixed(1)}`,
          fill: 'none',
          stroke: '#fbbf24',
          'stroke-width': '1.5',
          'stroke-opacity': '0.9',
          class: 'river-link',
        })
      );
    }
  };

  const placeTip = () => {
    if (!hovered) return;
    const rect = svg.getBoundingClientRect();
    const innerRect = inner.getBoundingClientRect();
    tip.style.left = `${rect.left - innerRect.left + (hovered.cx / W) * rect.width}px`;
    tip.style.top = `${rect.top - innerRect.top + (hovered.cy / H) * rect.height - 16}px`;
  };

  const setHover = (s: Stone | null) => {
    hovered = s;
    wrap.classList.toggle('river-focus', !!s);
    const related = new Set<number>();
    if (s) {
      related.add(s.tech.id);
      for (const id of s.tech.dependsOn ?? []) related.add(id);
      for (const o of stones) if (o.tech.dependsOn?.includes(s.tech.id)) related.add(o.tech.id);
    }
    for (const o of stones) o.g.classList.toggle('is-related', related.has(o.tech.id));
    if (s) {
      tip.replaceChildren();
      const name = document.createElement('div');
      name.className = 'font-semibold';
      name.textContent = `${String(s.tech.id).padStart(2, '0')} · ${s.tech.name}`;
      const meta = document.createElement('div');
      meta.className = 'mt-0.5 text-mist';
      meta.textContent = `${opts.ringLabel(s.tech.ring)} · ${momentumWord[s.tech.momentum]} · ${s.tech.timeHorizon}`;
      tip.append(name, meta);
      const deps = (s.tech.dependsOn ?? []).map((id) => byId.get(id)?.name).filter(Boolean);
      if (deps.length) {
        const d = document.createElement('div');
        d.className = 'mt-1 text-amber-300';
        d.textContent = `Builds on: ${deps.join(', ')}`;
        tip.appendChild(d);
      }
      tip.style.opacity = '1';
      placeTip();
    } else {
      tip.style.opacity = '0';
    }
    drawLinks();
  };

  for (const s of stones) {
    s.g.addEventListener('pointerenter', () => setHover(s));
    s.g.addEventListener('pointerleave', () => hovered === s && setHover(null));
    s.g.addEventListener('focus', () => setHover(s));
    s.g.addEventListener('blur', () => hovered === s && setHover(null));
    s.g.addEventListener('click', (ev) => {
      ev.stopPropagation();
      opts.onSelect(s.tech.id);
    });
    s.g.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        opts.onSelect(s.tech.id);
      }
    });
  }

  /* ------------------------------------------------------------------ frame */

  const start = performance.now();
  let prev = start;
  let frame = 0;

  const draw = (now: number) => {
    const t = now - start;
    const dt = Math.min(64, now - prev);
    prev = now;

    for (const p of particles) {
      p.x += p.speed * dt;
      if (p.x > RIGHT) p.x = LEFT;
      const y = p.y + Math.sin((p.x + p.seed * 40) / 38) * 3;
      p.node.setAttribute('cx', p.x.toFixed(1));
      p.node.setAttribute('cy', y.toFixed(1));
      // Fade in at the source and out at the shore.
      const edge = Math.min(1, (p.x - LEFT) / 60, (RIGHT - p.x) / 60);
      p.node.style.opacity = String(Math.max(0, edge));
    }

    for (const s of stones) {
      const k = intro ? easeOut((t - s.delay) / 1100) : 1;
      const bob = motion ? Math.sin(t / 1100 + s.seed) * 2.2 : 0;
      const sway = motion ? Math.sin(t / 1700 + s.seed * 2) * 1.6 : 0;
      s.cx = s.x - (1 - k) * 180 + sway;
      s.cy = s.y + bob;
      s.g.setAttribute('transform', `translate(${s.cx.toFixed(1)},${s.cy.toFixed(1)})`);
      s.g.style.opacity = String(k);
    }

    if (hovered) {
      drawLinks();
      placeTip();
    }

    if (motion || (intro && t < 3200)) frame = requestAnimationFrame(draw);
    else frame = 0;
  };
  frame = requestAnimationFrame(draw);

  return {
    destroy: () => {
      if (frame) cancelAnimationFrame(frame);
    },
  };
}
