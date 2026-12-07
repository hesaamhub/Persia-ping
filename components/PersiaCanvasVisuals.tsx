'use client';

import React, { useEffect, useRef } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * Silky deep-blue -> sky-blue flowing wave canvas with subtle specular sheen
 * and fine grain, used for splash, login top mesh, and dark accents.
 */
export function FlowingWavesCanvas({
  className = '',
  animate = true,
}: {
  className?: string;
  animate?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldAnimate = animate && !prefersReduced;

    let rafId = 0;
    let phase = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;

      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#07226B');
      bg.addColorStop(0.35, '#1357DC');
      bg.addColorStop(0.72, '#3BA1FF');
      bg.addColorStop(1, '#A6E1FF');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const ribbons = [
        { baseY: h * 0.36, amp: h * 0.085, shift: 0, c1: 'rgba(182,235,255,0.48)', c2: 'rgba(18,86,222,0.16)' },
        { baseY: h * 0.58, amp: h * 0.105, shift: 1.7, c1: 'rgba(224,246,255,0.40)', c2: 'rgba(10,44,142,0.18)' },
        { baseY: h * 0.80, amp: h * 0.065, shift: 3.3, c1: 'rgba(244,251,255,0.34)', c2: 'rgba(42,134,255,0.12)' },
      ];

      for (const r of ribbons) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        const steps = 32;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = w * t;
          const y =
            r.baseY +
            Math.sin(t * 2.3 * Math.PI + phase + r.shift) * r.amp +
            (0.5 - t) * h * 0.15;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const grad = ctx.createLinearGradient(w, 0, 0, h);
        grad.addColorStop(0, r.c1);
        grad.addColorStop(1, r.c2);
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Subtle film grain texture
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      let seed = 42;
      for (let i = 0; i < 95; i++) {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        const gx = (seed / 4294967296) * w;
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        const gy = (seed / 4294967296) * h;
        ctx.fillRect(gx, gy, 1.4, 1.4);
      }

      if (shouldAnimate) {
        phase += 0.011;
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [animate]);

  return (
    <canvas
      ref={canvasRef}
      width={480}
      height={360}
      aria-hidden="true"
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

/**
 * Draws the new Persia Ping continuous geometric ribbon-"P" monogram
 * matching the user's attached logo mark (slanted left leg flowing smoothly
 * into a wide rounded horizontal P bowl), rendered in signature Persia Ping blue.
 */
function drawRibbonPPath(ctx: CanvasRenderingContext2D, s: number) {
  // Coordinates normalized in [0..1] based on attached geometric ribbon-P reference
  ctx.beginPath();
  // Bottom-left slanted foot
  ctx.moveTo(s * 0.13, s * 0.77);
  ctx.quadraticCurveTo(s * 0.11, s * 0.77, s * 0.125, s * 0.71);
  // Left slanted stem rising up
  ctx.lineTo(s * 0.215, s * 0.36);
  ctx.quadraticCurveTo(s * 0.23, s * 0.30, s * 0.295, s * 0.30);
  // Top arch of left wave
  ctx.lineTo(s * 0.365, s * 0.30);
  ctx.quadraticCurveTo(s * 0.435, s * 0.30, s * 0.455, s * 0.375);
  // Inner dip entering the P bowl bottom
  ctx.lineTo(s * 0.478, s * 0.465);
  ctx.quadraticCurveTo(s * 0.492, s * 0.515, s * 0.545, s * 0.515);
  // Inner bottom curve of P bowl
  ctx.lineTo(s * 0.675, s * 0.515);
  ctx.bezierCurveTo(s * 0.735, s * 0.515, s * 0.765, s * 0.475, s * 0.765, s * 0.425);
  ctx.bezierCurveTo(s * 0.765, s * 0.375, s * 0.735, s * 0.34, s * 0.675, s * 0.34);
  // Inner top bar returning left with crisp angled cut
  ctx.lineTo(s * 0.545, s * 0.34);
  ctx.quadraticCurveTo(s * 0.505, s * 0.34, s * 0.49, s * 0.30);
  ctx.lineTo(s * 0.46, s * 0.22);
  ctx.quadraticCurveTo(s * 0.45, s * 0.195, s * 0.485, s * 0.195);
  // Outer top edge of P bowl
  ctx.lineTo(s * 0.69, s * 0.195);
  // Outer right rounded loop of P
  ctx.bezierCurveTo(s * 0.84, s * 0.195, s * 0.905, s * 0.29, s * 0.905, s * 0.425);
  ctx.bezierCurveTo(s * 0.905, s * 0.565, s * 0.825, s * 0.66, s * 0.675, s * 0.66);
  // Outer bottom of P bowl flowing back into the wave valley
  ctx.lineTo(s * 0.515, s * 0.66);
  ctx.quadraticCurveTo(s * 0.42, s * 0.66, s * 0.395, s * 0.565);
  ctx.lineTo(s * 0.375, s * 0.485);
  ctx.quadraticCurveTo(s * 0.365, s * 0.445, s * 0.342, s * 0.445);
  ctx.quadraticCurveTo(s * 0.322, s * 0.445, s * 0.312, s * 0.485);
  // Inner right edge of left stem descending to foot
  ctx.lineTo(s * 0.255, s * 0.72);
  ctx.quadraticCurveTo(s * 0.242, s * 0.77, s * 0.19, s * 0.77);
  ctx.closePath();
}

/**
 * Persia Ping geometric ribbon-"P" logo mark.
 * - variant="icon" (or withWaveBackdrop=true): blue-and-white radiant squircle app icon with blue ribbon P
 * - variant="mark": clean standalone Persia Ping blue ribbon P (no square box)
 * - variant="light": pure white ribbon P for dark/blue surfaces
 */
export function PersiaLogoMark({
  size = 76,
  withWaveBackdrop = false,
  variant,
}: {
  size?: number;
  withWaveBackdrop?: boolean;
  variant?: 'icon' | 'mark' | 'light';
}) {
  const resolvedVariant = variant ?? (withWaveBackdrop ? 'icon' : 'mark');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const s = canvas.width;
    ctx.clearRect(0, 0, s, s);

    drawRibbonPPath(ctx, s);

    if (resolvedVariant === 'light') {
      const grad = ctx.createLinearGradient(0, 0, s, s);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(1, '#DDF1FF');
      ctx.fillStyle = grad;
      ctx.fill();
    } else {
      // Signature Persia Ping vibrant royal -> sky blue gradient
      const grad = ctx.createLinearGradient(s * 0.12, s * 0.78, s * 0.90, s * 0.18);
      grad.addColorStop(0, '#0D52DF');
      grad.addColorStop(0.55, '#1F83FF');
      grad.addColorStop(1, '#55B9FF');
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }, [resolvedVariant]);

  if (resolvedVariant === 'mark' || resolvedVariant === 'light') {
    return (
      <canvas
        ref={canvasRef}
        width={180}
        height={180}
        style={{ width: size, height: size }}
        aria-hidden="true"
        className="shrink-0 block"
      />
    );
  }

  // App Icon: luminous white-and-blue gradient squircle holding the vibrant Persia Ping blue ribbon P
  return (
    <div
      style={{
        width: size,
        height: size,
        background:
          'linear-gradient(145deg, #FFFFFF 0%, #EEF7FF 52%, #C9E7FF 100%)',
      }}
      className="relative rounded-[28%] border border-white shadow-[0_10px_28px_rgba(24,116,255,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] flex items-center justify-center shrink-0 overflow-hidden"
    >
      {/* Subtle sky-blue corner aura matching blue-and-white icon palette */}
      <div
        aria-hidden="true"
        className="absolute -bottom-3 -right-3 w-3/4 h-3/4 rounded-full bg-[#3DA2FF]/24 blur-md pointer-events-none"
      />
      <canvas
        ref={canvasRef}
        width={180}
        height={180}
        style={{ width: size * 0.74, height: size * 0.74 }}
        aria-hidden="true"
        className="relative z-10 block"
      />
    </div>
  );
}

/**
 * Dual-layer frosted-blue glassmorphic icon tile inspired by the user's
 * frosted-blue icon reference sheets (vibrant blue accent layer behind a
 * translucent frosted glass squircle holding a crisp Lucide icon).
 */
export function GlassBlueIcon({
  icon: Icon,
  size = 44,
  darkMode = false,
  tone = 'blue',
}: {
  icon: LucideIcon;
  size?: number;
  darkMode?: boolean;
  tone?: 'blue' | 'emerald' | 'rose' | 'violet' | 'amber';
}) {
  const accentMap = {
    blue: 'from-[#166BFF] to-[#4FB4FF]',
    emerald: 'from-[#0EA575] to-[#3CE2A9]',
    rose: 'from-[#F43F5E] to-[#FB7185]',
    violet: 'from-[#6D5BFF] to-[#A78BFA]',
    amber: 'from-[#F59E0B] to-[#FCD34D]',
  }[tone];

  const iconColorMap = {
    blue: darkMode ? 'text-sky-200' : 'text-[#166BFF]',
    emerald: darkMode ? 'text-emerald-200' : 'text-[#0EA575]',
    rose: darkMode ? 'text-rose-200' : 'text-[#E11D48]',
    violet: darkMode ? 'text-violet-200' : 'text-[#6D5BFF]',
    amber: darkMode ? 'text-amber-200' : 'text-[#D97706]',
  }[tone];

  const iconPx = Math.round(size * 0.46);

  return (
    <div
      style={{ width: size, height: size }}
      className="relative flex items-center justify-center shrink-0"
    >
      {/* Back vibrant translucent glow shape peeking out like frosted-glass icon sheets */}
      <div
        aria-hidden="true"
        className={`absolute -top-0.5 -right-0.5 w-[64%] h-[64%] rounded-[36%] bg-gradient-to-br ${accentMap} opacity-85 blur-[2px]`}
      />
      {/* Front frosted glass squircle */}
      <div
        className={`relative z-10 w-full h-full rounded-[32%] backdrop-blur-md border flex items-center justify-center ${
          darkMode
            ? 'bg-[#10285C]/75 border-sky-300/30 shadow-[0_6px_16px_rgba(3,12,38,0.45)]'
            : 'bg-white/78 border-white/95 shadow-[0_8px_20px_rgba(22,107,255,0.14),inset_0_1px_1px_rgba(255,255,255,0.95)]'
        }`}
      >
        <Icon style={{ width: iconPx, height: iconPx }} strokeWidth={1.75} className={iconColorMap} />
      </div>
    </div>
  );
}

/**
 * Dynamic Connection-State Atmospheric Dome Canvas:
 * - Disconnected -> Crimson/Coral Red atmospheric dome
 * - Connecting   -> Cool Architectural Slate/Gray pulsing dome
 * - Connected    -> Signature Persia Ping Sky-Blue luminous dome
 */
export function HomeSkyDomeCanvas({
  vpnState,
  darkMode = false,
}: {
  vpnState: 'disconnected' | 'connecting' | 'connected';
  darkMode?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let t = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // State-driven atmospheric sky gradient (Red = disconnected, Gray = connecting, Blue = connected)
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      if (darkMode) {
        if (vpnState === 'connected') {
          bg.addColorStop(0, '#072A63');
          bg.addColorStop(0.55, '#0F4EA0');
          bg.addColorStop(1, '#1A74CC');
        } else if (vpnState === 'connecting') {
          bg.addColorStop(0, '#1B2433');
          bg.addColorStop(0.55, '#334155');
          bg.addColorStop(1, '#475569');
        } else {
          bg.addColorStop(0, '#4C0D1D');
          bg.addColorStop(0.55, '#881733');
          bg.addColorStop(1, '#B82545');
        }
      } else {
        if (vpnState === 'connected') {
          bg.addColorStop(0, '#62BAFF');
          bg.addColorStop(0.52, '#9CD7FF');
          bg.addColorStop(1, '#DCF3FF');
        } else if (vpnState === 'connecting') {
          bg.addColorStop(0, '#9AA8BA');
          bg.addColorStop(0.55, '#C8D3E0');
          bg.addColorStop(1, '#EDF2F7');
        } else {
          bg.addColorStop(0, '#FF6879');
          bg.addColorStop(0.52, '#FFA5B1');
          bg.addColorStop(1, '#FFE6EA');
        }
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Origin centered right at the porcelain power-sphere horizon
      const cx = w / 2;
      const cy = h * 0.94;

      if (vpnState === 'connecting' && !prefersReduced) {
        // 3 silky expanding silver-slate rings while handshaking
        for (let i = 0; i < 3; i++) {
          const p = (t * 0.8 + i / 3) % 1;
          const r = w * (0.22 + p * 0.58);
          const alpha = (1 - p) * (darkMode ? 0.30 : 0.50);
          const dome = ctx.createRadialGradient(cx, cy - r * 0.32, r * 0.1, cx, cy, r);
          dome.addColorStop(0, `rgba(255,255,255,${alpha})`);
          dome.addColorStop(0.68, `rgba(226,232,240,${alpha * 0.55})`);
          dome.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.beginPath();
          ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
          ctx.fillStyle = dome;
          ctx.fill();
        }
      } else {
        const breath = vpnState === 'connected' && !prefersReduced ? Math.sin(t * 2) * 7 : 0;

        // Outer massive translucent dome
        const outerR = w * 0.66 + breath;
        const outerGrad = ctx.createLinearGradient(cx, cy - outerR, cx, cy);
        if (darkMode) {
          outerGrad.addColorStop(
            0,
            vpnState === 'connected'
              ? 'rgba(130,210,255,0.24)'
              : 'rgba(255,165,180,0.22)'
          );
          outerGrad.addColorStop(1, 'rgba(255,255,255,0.02)');
        } else {
          outerGrad.addColorStop(0, 'rgba(255,255,255,0.62)');
          outerGrad.addColorStop(
            0.5,
            vpnState === 'connected'
              ? 'rgba(182,229,255,0.34)'
              : 'rgba(255,198,206,0.34)'
          );
          outerGrad.addColorStop(1, 'rgba(255,255,255,0.06)');
        }
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, Math.PI, Math.PI * 2);
        ctx.fillStyle = outerGrad;
        ctx.fill();

        // Inner radiant dome
        const innerR = w * 0.42 + breath * 0.6;
        const innerGrad = ctx.createLinearGradient(cx, cy - innerR, cx, cy);
        if (darkMode) {
          innerGrad.addColorStop(
            0,
            vpnState === 'connected'
              ? 'rgba(170,230,255,0.34)'
              : 'rgba(255,192,202,0.30)'
          );
          innerGrad.addColorStop(1, 'rgba(255,255,255,0.05)');
        } else {
          innerGrad.addColorStop(0, 'rgba(255,255,255,0.84)');
          innerGrad.addColorStop(
            0.55,
            vpnState === 'connected'
              ? 'rgba(198,238,255,0.44)'
              : 'rgba(255,212,218,0.44)'
          );
          innerGrad.addColorStop(1, 'rgba(255,255,255,0.12)');
        }
        ctx.beginPath();
        ctx.arc(cx, cy, innerR, Math.PI, Math.PI * 2);
        ctx.fillStyle = innerGrad;
        ctx.fill();
      }

      if (!prefersReduced && (vpnState === 'connecting' || vpnState === 'connected')) {
        t += 0.016;
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [vpnState, darkMode]);

  return (
    <canvas
      ref={canvasRef}
      width={780}
      height={500}
      aria-hidden="true"
      className="w-full h-full object-cover block"
    />
  );
}

/**
 * Real World Map Canvas:
 * Renders neutral light-gray world continents & European/global country silhouettes.
 * When connected, highlights the EXACT active country in vibrant emerald green (#17C48B)
 * with a glowing animated pin/beacon marker while every other country stays neutral gray.
 */
interface CountryGeo {
  poly: [number, number][];
  pin: [number, number];
}

// Normalized [x, y] coordinates on a clean 2:1 world map projection (focused with rich Europe/Eurasia fidelity)
const BACKGROUND_LANDMASSES: [number, number][][] = [
  // North America
  [
    [0.04, 0.20], [0.13, 0.14], [0.24, 0.16], [0.30, 0.25], [0.27, 0.37],
    [0.21, 0.44], [0.18, 0.51], [0.13, 0.46], [0.09, 0.36], [0.05, 0.28],
  ],
  // Greenland
  [
    [0.31, 0.08], [0.40, 0.07], [0.42, 0.17], [0.36, 0.21], [0.32, 0.15],
  ],
  // South America
  [
    [0.21, 0.55], [0.28, 0.56], [0.33, 0.66], [0.30, 0.78], [0.25, 0.90],
    [0.22, 0.85], [0.21, 0.71], [0.19, 0.62],
  ],
  // Western/Southern Europe base (France, Spain, Italy, Balkans)
  [
    [0.44, 0.34], [0.49, 0.31], [0.53, 0.34], [0.57, 0.35], [0.58, 0.42],
    [0.54, 0.44], [0.51, 0.41], [0.48, 0.43], [0.44, 0.42], [0.43, 0.38],
  ],
  // Norway (left of Sweden)
  [
    [0.49, 0.23], [0.525, 0.13], [0.545, 0.13], [0.515, 0.23], [0.495, 0.26],
  ],
  // Eastern Europe + Russia + Northern Asia
  [
    [0.57, 0.16], [0.71, 0.14], [0.86, 0.17], [0.94, 0.24], [0.91, 0.36],
    [0.85, 0.46], [0.78, 0.52], [0.72, 0.54], [0.67, 0.45], [0.60, 0.41],
    [0.57, 0.31],
  ],
  // Africa
  [
    [0.44, 0.47], [0.54, 0.46], [0.60, 0.54], [0.62, 0.65], [0.57, 0.80],
    [0.52, 0.83], [0.48, 0.72], [0.46, 0.61], [0.42, 0.55],
  ],
  // Middle East / Arabian Peninsula
  [
    [0.58, 0.45], [0.63, 0.47], [0.65, 0.54], [0.61, 0.57], [0.58, 0.51],
  ],
  // India + SE Asia
  [
    [0.69, 0.47], [0.74, 0.52], [0.72, 0.61], [0.68, 0.55],
  ],
  // Japan
  [
    [0.88, 0.36], [0.90, 0.38], [0.885, 0.43], [0.87, 0.41],
  ],
  // Indonesia
  [
    [0.77, 0.66], [0.84, 0.68], [0.83, 0.71], [0.76, 0.69],
  ],
  // Australia
  [
    [0.80, 0.74], [0.90, 0.73], [0.93, 0.83], [0.87, 0.89], [0.80, 0.84],
  ],
];

const HIGHLIGHT_COUNTRIES: Record<string, CountryGeo> = {
  SE: {
    // Sweden (Scandinavian center-east)
    poly: [
      [0.528, 0.14], [0.552, 0.155], [0.546, 0.235], [0.534, 0.285],
      [0.516, 0.285], [0.512, 0.23], [0.520, 0.175],
    ],
    pin: [0.533, 0.225],
  },
  FI: {
    // Finland (east of Sweden)
    poly: [
      [0.554, 0.14], [0.582, 0.165], [0.584, 0.245], [0.562, 0.268],
      [0.548, 0.24], [0.552, 0.18],
    ],
    pin: [0.566, 0.215],
  },
  DE: {
    // Germany (Central Europe)
    poly: [
      [0.502, 0.292], [0.536, 0.296], [0.542, 0.348], [0.524, 0.368],
      [0.498, 0.362], [0.495, 0.322],
    ],
    pin: [0.518, 0.330],
  },
  NL: {
    // Netherlands (Northwest of Germany)
    poly: [
      [0.480, 0.296], [0.501, 0.298], [0.500, 0.332], [0.478, 0.332],
    ],
    pin: [0.490, 0.314],
  },
  GB: {
    // United Kingdom
    poly: [
      [0.445, 0.262], [0.464, 0.275], [0.472, 0.332], [0.444, 0.338],
      [0.439, 0.296],
    ],
    pin: [0.456, 0.305],
  },
  IR: {
    // Iran plateau (neutral geographic highlight — never any Iran flag!)
    poly: [
      [0.614, 0.412], [0.662, 0.424], [0.674, 0.474], [0.646, 0.498],
      [0.616, 0.474], [0.606, 0.438],
    ],
    pin: [0.638, 0.448],
  },
};

export function WorldMapCanvas({
  countryCode,
  vpnState,
  darkMode = false,
}: {
  countryCode: string;
  vpnState: 'disconnected' | 'connecting' | 'connected';
  darkMode?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;
    const activeCode = countryCode.toUpperCase();

    const drawPoly = (pts: [number, number][], w: number, h: number) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x * w, y * h);
        else ctx.lineTo(x * w, y * h);
      });
      ctx.closePath();
    };

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle latitude/longitude dot-grid ocean ambiance
      ctx.fillStyle = darkMode ? 'rgba(148,186,245,0.08)' : 'rgba(148,163,184,0.14)';
      for (let gx = 18; gx < w; gx += 26) {
        for (let gy = 16; gy < h; gy += 24) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const inactiveFill = darkMode ? '#1A315B' : '#E2E8F0';
      const inactiveStroke = darkMode ? '#254278' : '#CBD5E1';

      // Draw background continents
      ctx.fillStyle = inactiveFill;
      ctx.strokeStyle = inactiveStroke;
      ctx.lineWidth = 1.1;
      for (const landmass of BACKGROUND_LANDMASSES) {
        drawPoly(landmass, w, h);
        ctx.fill();
        ctx.stroke();
      }

      // Draw all selectable country polygons (neutral gray unless connected & active!)
      Object.entries(HIGHLIGHT_COUNTRIES).forEach(([code, geo]) => {
        const isActive = code === activeCode;
        const isLitGreen = isActive && vpnState === 'connected';
        drawPoly(geo.poly, w, h);

        if (isLitGreen) {
          ctx.save();
          ctx.shadowColor = 'rgba(23, 196, 139, 0.55)';
          ctx.shadowBlur = 16;
          ctx.fillStyle = '#17C48B';
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = '#0D9468';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else if (isActive && vpnState === 'connecting') {
          ctx.fillStyle = darkMode ? '#475569' : '#94A3B8';
          ctx.fill();
          ctx.strokeStyle = darkMode ? '#64748B' : '#64748B';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        } else {
          ctx.fillStyle = inactiveFill;
          ctx.fill();
          ctx.strokeStyle = inactiveStroke;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      });

      // Draw pin / glowing beacon marker on active country
      const target = HIGHLIGHT_COUNTRIES[activeCode] ?? HIGHLIGHT_COUNTRIES.DE;
      const px = target.pin[0] * w;
      const py = target.pin[1] * h;

      if (vpnState === 'connected') {
        // Pulsing emerald beacon rings
        const pulse = prefersReduced ? 0.45 : (phase * 0.7) % 1;
        const ringR = 8 + pulse * 26;
        ctx.beginPath();
        ctx.arc(px, py, ringR, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(23, 196, 139, ${(1 - pulse) * 0.36})`;
        ctx.fill();

        // Secondary crisp ring
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(23, 196, 139, 0.25)';
        ctx.fill();

        // Map Pin Head (white rim + emerald core)
        ctx.beginPath();
        ctx.arc(px, py, 6.2, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#10B981';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = '#10B981';
        ctx.fill();
      } else if (vpnState === 'connecting') {
        const pulse = prefersReduced ? 0.5 : (phase * 1.1) % 1;
        ctx.beginPath();
        ctx.arc(px, py, 7 + pulse * 24, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(100, 116, 139, ${(1 - pulse) * 0.65})`;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#64748B';
        ctx.fill();
      } else {
        // Disconnected: muted coral dot on target country
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#F43F5E';
        ctx.fill();
      }

      if (!prefersReduced && (vpnState === 'connected' || vpnState === 'connecting')) {
        phase += 0.018;
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [countryCode, vpnState, darkMode]);

  return (
    <canvas
      ref={canvasRef}
      width={680}
      height={320}
      aria-label="Global connection map"
      className="w-full h-full block"
    />
  );
}

/**
 * Exact Dribbble Speed Test Radial Bar Gauge:
 * 44 crisp radial rounded bars spanning 206 degrees (no solid track),
 * active bars luminous sky-blue #58B5FF, inactive bars cool silver #E5E9F0.
 */
export function SpeedBarArcGaugeCanvas({
  valueMbps,
  maxMbps = 100,
  darkMode = false,
}: {
  valueMbps: number;
  maxMbps?: number;
  darkMode?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentRef = useRef<number>(valueMbps);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;

    const renderFrame = (displayVal: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const startAngle = Math.PI * 0.94;
      const sweepAngle = Math.PI * 1.12;
      const cx = w / 2;
      const cy = h * 0.80;
      const outerR = w * 0.43;
      const innerR = outerR - 38;
      const totalBars = 44;
      const ratio = Math.max(0, Math.min(1, displayVal / maxMbps));
      const litCount = Math.round(ratio * totalBars);

      for (let i = 0; i <= totalBars; i++) {
        const frac = i / totalBars;
        const angle = startAngle + sweepAngle * frac;
        const x1 = cx + Math.cos(angle) * innerR;
        const y1 = cy + Math.sin(angle) * innerR;
        const x2 = cx + Math.cos(angle) * outerR;
        const y2 = cy + Math.sin(angle) * outerR;

        const isLit = i <= litCount && displayVal > 0;

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        if (isLit) {
          ctx.strokeStyle = darkMode ? '#57B8FF' : '#58B5FF';
        } else {
          ctx.strokeStyle = darkMode ? 'rgba(255,255,255,0.14)' : '#E5E9F0';
        }
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    };

    if (prefersReduced) {
      currentRef.current = valueMbps;
      renderFrame(valueMbps);
      return;
    }

    const animateStep = () => {
      const diff = valueMbps - currentRef.current;
      if (Math.abs(diff) < 0.25) {
        currentRef.current = valueMbps;
        renderFrame(valueMbps);
        return;
      }
      currentRef.current += diff * 0.14;
      renderFrame(currentRef.current);
      rafId = requestAnimationFrame(animateStep);
    };

    animateStep();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [valueMbps, maxMbps, darkMode]);

  return (
    <canvas
      ref={canvasRef}
      width={620}
      height={390}
      aria-hidden="true"
      className="w-[300px] h-[188px] mx-auto block"
    />
  );
}

/**
 * Luminous Sky-Blue Orbital Globe Canvas (inspired by reference image 16,
 * styled in Persia Ping's airy sky-blue gradient language for Onboarding Slide 3).
 */
export function OrbitalGlobeCanvas({ darkMode = false }: { darkMode?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let angle = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = w * 0.30;
      ctx.clearRect(0, 0, w, h);

      // Soft ambient sky halo
      const halo = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 1.55);
      halo.addColorStop(0, darkMode ? 'rgba(56,161,255,0.34)' : 'rgba(62,166,255,0.28)');
      halo.addColorStop(1, 'rgba(62,166,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);

      // Luminous globe sphere
      const sphere = ctx.createRadialGradient(
        cx - r * 0.32,
        cy - r * 0.34,
        r * 0.12,
        cx,
        cy,
        r
      );
      sphere.addColorStop(0, '#BCE6FF');
      sphere.addColorStop(0.45, '#3AA0FF');
      sphere.addColorStop(0.85, '#135CE6');
      sphere.addColorStop(1, '#0A3194');
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = sphere;
      ctx.fill();

      // Subtle latitude rings inside sphere
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.4;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.ellipse(cx, cy + i * r * 0.34, r * 0.96, r * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Orbiting white route ellipses + moving glowing nodes
      const orbits = [
        { rx: r * 1.42, ry: r * 0.46, rot: -0.26, speed: 1 },
        { rx: r * 1.32, ry: r * 0.52, rot: 0.72, speed: -0.8 },
      ];
      orbits.forEach((orb, idx) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(orb.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, orb.rx, orb.ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = darkMode ? 'rgba(186,230,253,0.45)' : 'rgba(24,119,242,0.34)';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        const nodeTheta = angle * orb.speed + idx * 2.2;
        const nx = Math.cos(nodeTheta) * orb.rx;
        const ny = Math.sin(nodeTheta) * orb.ry;
        ctx.beginPath();
        ctx.arc(nx, ny, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#1E88FF';
        ctx.stroke();
        ctx.restore();
      });

      if (!prefersReduced) {
        angle += 0.015;
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [darkMode]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={260}
      aria-hidden="true"
      className="w-[220px] h-[160px] mx-auto block"
    />
  );
}

/**
 * Dreamy vector country silhouettes (retained for auxiliary previews).
 */
export function CountryMapCanvas({
  countryCode,
  fill,
  size = 112,
}: {
  countryCode: string;
  fill: string;
  size?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = fill;

    const drawPoly = (pts: [number, number][]) => {
      ctx.beginPath();
      pts.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(x * w, y * h);
        else ctx.lineTo(x * w, y * h);
      });
      ctx.closePath();
      ctx.fill();
    };

    switch (countryCode.toUpperCase()) {
      case 'SE':
        drawPoly([
          [0.56, 0.08], [0.68, 0.14], [0.64, 0.30], [0.57, 0.44],
          [0.62, 0.62], [0.54, 0.80], [0.44, 0.92], [0.35, 0.86],
          [0.39, 0.66], [0.34, 0.48], [0.43, 0.30], [0.48, 0.16],
        ]);
        break;
      case 'DE':
        drawPoly([
          [0.42, 0.10], [0.62, 0.14], [0.74, 0.26], [0.72, 0.48],
          [0.78, 0.64], [0.64, 0.86], [0.42, 0.88], [0.28, 0.78],
          [0.24, 0.52], [0.30, 0.28],
        ]);
        break;
      case 'NL':
        drawPoly([
          [0.48, 0.14], [0.72, 0.18], [0.78, 0.42], [0.68, 0.68],
          [0.54, 0.84], [0.34, 0.78], [0.26, 0.56], [0.34, 0.32],
        ]);
        break;
      case 'FI':
        drawPoly([
          [0.46, 0.08], [0.64, 0.16], [0.68, 0.38], [0.74, 0.62],
          [0.62, 0.84], [0.40, 0.88], [0.30, 0.72], [0.38, 0.46], [0.36, 0.24],
        ]);
        break;
      case 'GB':
        drawPoly([
          [0.44, 0.10], [0.58, 0.18], [0.54, 0.36], [0.66, 0.56],
          [0.72, 0.76], [0.52, 0.86], [0.30, 0.82], [0.38, 0.60],
          [0.34, 0.38],
        ]);
        break;
      default:
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * 0.14);
        ctx.lineTo(w * 0.80, h * 0.26);
        ctx.lineTo(w * 0.80, h * 0.54);
        ctx.quadraticCurveTo(w * 0.80, h * 0.78, w * 0.5, h * 0.88);
        ctx.quadraticCurveTo(w * 0.20, h * 0.78, w * 0.20, h * 0.54);
        ctx.lineTo(w * 0.20, h * 0.26);
        ctx.closePath();
        ctx.fill();
        break;
    }
  }, [countryCode, fill]);

  return (
    <canvas
      ref={canvasRef}
      width={200}
      height={200}
      style={{ width: size, height: size }}
      aria-hidden="true"
      className="pointer-events-none select-none"
    />
  );
}
