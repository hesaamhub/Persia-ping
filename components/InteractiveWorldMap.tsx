'use client';

import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlasRaw from 'world-atlas/countries-110m.json';
import {
  computeMapCameraTransform,
  getCountryNumericId,
  getZoomForCountry,
} from '@/lib/world-map-math';
import { GLOBAL_CAROUSEL_COUNTRIES } from '@/lib/preview-servers';

interface InteractiveWorldMapProps {
  vpnState: 'disconnected' | 'connecting' | 'connected';
  activeCountryCode: string;
  activeLat: number;
  activeLon: number;
  originLat: number;
  originLon: number;
  activeLabel: string;
  /** Vertical focal ratio (0..1) so beacon centers cleanly in the open map space above floating Liquid Glass cards */
  anchorYRatio?: number;
}

const VIEW_W = 392;
const VIEW_H = 788;
const BASE_MAP_W = 960;
const BASE_MAP_H = 500;
const ANCHOR_X_RATIO = 0.5;

interface ProjectedCountry {
  id: string;
  d: string;
}

/**
 * Full-Screen Vector World Map (world-atlas 110m Natural Earth projection):
 * - Spans the entire Home viewport beneath floating Apple Liquid Glass overlays.
 * - Renders subtle luminous server hub dots across global VPN locations.
 * - Smoothly pans & zooms via spring physics so the active IP location (Iran when
 *   disconnected, or the active VPN city when connected) glides directly to the
 *   open upper focal zone above the floating cards.
 * - Draws a continuous luminous gradient tunnel arc when connected (zero dashed breaks).
 */
export function InteractiveWorldMap({
  vpnState,
  activeCountryCode,
  activeLat,
  activeLon,
  originLat,
  originLon,
  activeLabel,
  anchorYRatio = 0.28,
}: InteractiveWorldMapProps) {
  const isConnected = vpnState === 'connected';
  const isConnecting = vpnState === 'connecting';

  const { countries, projection, serverHubDots } = useMemo(() => {
    const proj = geoNaturalEarth1()
      .scale(178)
      .translate([BASE_MAP_W / 2, BASE_MAP_H / 2 + 12]);
    const pathGen = geoPath(proj);

    const topology = worldAtlasRaw as unknown as Topology<{
      countries: GeometryCollection;
    }>;
    const fc = feature(topology, topology.objects.countries);

    const projected: ProjectedCountry[] = [];
    for (const feat of fc.features) {
      const idStr = String(feat.id ?? '').padStart(3, '0');
      if (idStr === '010') continue;
      const d = pathGen(feat);
      if (d) {
        projected.push({ id: idStr, d });
      }
    }

    const dots = GLOBAL_CAROUSEL_COUNTRIES.map((group) => {
      const node = group.nodes[0];
      const pt = proj([node.lon, node.lat]);
      return pt ? { code: group.code, x: pt[0], y: pt[1] } : null;
    }).filter((item): item is { code: string; x: number; y: number } => item !== null);

    return { countries: projected, projection: proj, serverHubDots: dots };
  }, []);

  const activeNumericId = getCountryNumericId(activeCountryCode);

  const activePoint = useMemo<[number, number]>(
    () => projection([activeLon, activeLat]) ?? [BASE_MAP_W / 2, BASE_MAP_H / 2],
    [projection, activeLon, activeLat]
  );
  const originPoint = useMemo<[number, number]>(
    () => projection([originLon, originLat]) ?? [BASE_MAP_W / 2, BASE_MAP_H / 2],
    [projection, originLon, originLat]
  );

  const zoom = getZoomForCountry(activeCountryCode);
  const camera = computeMapCameraTransform({
    targetX: activePoint[0],
    targetY: activePoint[1],
    viewportWidth: VIEW_W,
    viewportHeight: VIEW_H,
    zoom,
    anchorXRatio: ANCHOR_X_RATIO,
    anchorYRatio,
  });

  // Smooth quadratic Bezier route arc from origin IP to active VPN server
  const routeArc = useMemo(() => {
    const [x1, y1] = originPoint;
    const [x2, y2] = activePoint;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return null;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2 - Math.min(44, dist * 0.22);
    return {
      x1,
      y1,
      x2,
      y2,
      d: `M ${x1.toFixed(2)} ${y1.toFixed(2)} Q ${midX.toFixed(2)} ${midY.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    };
  }, [activePoint, originPoint]);

  const activeFill = isConnected
    ? '#1E4652'
    : isConnecting
      ? '#2C3A50'
      : '#4A2F42';

  const activeStroke = isConnected
    ? '#2BE2A5'
    : isConnecting
      ? '#7DD3FC'
      : '#F46A87';

  return (
    <div
      data-testid="interactive-world-map"
      data-active-country={activeCountryCode.toUpperCase()}
      data-vpn-state={vpnState}
      aria-label={activeLabel}
      className="absolute inset-0 overflow-hidden bg-[#121721]"
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full block select-none"
      >
        <defs>
          {routeArc && (
            <linearGradient
              id="pp-tunnel-arc-grad"
              gradientUnits="userSpaceOnUse"
              x1={routeArc.x1}
              y1={routeArc.y1}
              x2={routeArc.x2}
              y2={routeArc.y2}
            >
              <stop
                offset="0%"
                stopColor={isConnected ? '#38BDF8' : '#94A3B8'}
                stopOpacity="0.12"
              />
              <stop
                offset="48%"
                stopColor={isConnected ? '#22B8FF' : '#94A3B8'}
                stopOpacity="0.64"
              />
              <stop
                offset="100%"
                stopColor={isConnected ? '#2BE2A5' : '#CBD5E1'}
                stopOpacity="0.96"
              />
            </linearGradient>
          )}
          <filter id="pp-arc-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="1.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect width={VIEW_W} height={VIEW_H} fill="#111620" />

        <motion.g
          initial={false}
          animate={{
            x: camera.tx,
            y: camera.ty,
            scale: camera.scale,
          }}
          transition={{
            type: 'spring',
            stiffness: 64,
            damping: 18,
            mass: 0.95,
          }}
          style={{ originX: 0, originY: 0 }}
        >
          {/* Subtle Graticule Lines */}
          <g stroke="rgba(255,255,255,0.032)" strokeWidth={0.35} fill="none">
            {[110, 180, 250, 320, 390].map((gy) => (
              <line key={`h-${gy}`} x1={0} y1={gy} x2={BASE_MAP_W} y2={gy} />
            ))}
            {[160, 320, 480, 640, 800].map((gx) => (
              <line key={`v-${gx}`} x1={gx} y1={0} x2={gx} y2={BASE_MAP_H} />
            ))}
          </g>

          {/* Complete World Country Polygons */}
          {countries.map((c, idx) => {
            const isHighlighted = activeNumericId !== null && c.id === activeNumericId;
            return (
              <path
                key={`${c.id}-${idx}`}
                d={c.d}
                fill={isHighlighted ? activeFill : '#232A38'}
                stroke={isHighlighted ? activeStroke : '#353F54'}
                strokeWidth={isHighlighted ? 0.54 : 0.28}
                vectorEffect="non-scaling-stroke"
                style={{
                  transition: 'fill 450ms ease, stroke 450ms ease',
                }}
              />
            );
          })}

          {/* Luminous Global Server Hub Dots (like TieraVPN Liquid Glass dark map) */}
          <g>
            {serverHubDots.map((hub) => {
              const isCurrentHub =
                (isConnected || isConnecting) &&
                hub.code.toUpperCase() === activeCountryCode.toUpperCase();
              if (isCurrentHub) return null;
              return (
                <g key={hub.code}>
                  <circle cx={hub.x} cy={hub.y} r={2.2} fill="#60BAFF" fillOpacity={0.18} />
                  <circle cx={hub.x} cy={hub.y} r={0.95} fill="#E2EEFF" fillOpacity={0.85} />
                </g>
              );
            })}
          </g>

          {/* Continuous Luminous Tunnel Arc (Zero dashed fragmentation at any zoom) */}
          {(isConnected || isConnecting) && routeArc && (
            <motion.g
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
            >
              <path
                d={routeArc.d}
                fill="none"
                stroke={isConnected ? 'rgba(43, 226, 165, 0.24)' : 'rgba(148, 163, 184, 0.18)'}
                strokeWidth={5.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={routeArc.d}
                fill="none"
                stroke="url(#pp-tunnel-arc-grad)"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                filter="url(#pp-arc-glow)"
              />
              <circle
                cx={originPoint[0]}
                cy={originPoint[1]}
                r={1.1}
                fill="#38BDF8"
                fillOpacity={0.75}
              />
            </motion.g>
          )}
        </motion.g>
      </svg>

      {/* Live Centered Beacon Pin (Always Dead-Center on the Active IP Location!) */}
      <motion.div
        key={`${vpnState}-${activeCountryCode}`}
        initial={{ scale: 0.72, opacity: 0.5 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 18 }}
        aria-hidden="true"
        style={{ left: `${ANCHOR_X_RATIO * 100}%`, top: `${anchorYRatio * 100}%` }}
        className="absolute -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none"
      >
        {isConnected ? (
          <>
            <span className="absolute -inset-7 rounded-full bg-[#1ED78A]/22 blur-[2px] animate-ping" />
            <span className="absolute -inset-4 rounded-full bg-[#1ED78A]/28" />
            <span className="relative flex items-center justify-center w-5 h-5 rounded-full bg-white shadow-[0_0_22px_rgba(30,215,138,0.88)]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#16C984]" />
            </span>
          </>
        ) : isConnecting ? (
          <>
            <span className="absolute -inset-7 rounded-full bg-sky-400/22 animate-ping" />
            <span className="absolute -inset-3.5 rounded-full bg-slate-300/24" />
            <span className="relative flex items-center justify-center w-5 h-5 rounded-full bg-white shadow-[0_0_20px_rgba(148,163,184,0.8)]">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-500" />
            </span>
          </>
        ) : (
          <>
            <span className="absolute -inset-7 rounded-full bg-[#FF5A78]/26 blur-[2px]" />
            <span className="absolute -inset-3.5 rounded-full bg-[#FF5A78]/34" />
            <span className="relative flex items-center justify-center w-5 h-5 rounded-full bg-white shadow-[0_0_24px_rgba(255,90,120,0.85)]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F44366]" />
            </span>
          </>
        )}
      </motion.div>
    </div>
  );
}
