import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Cpu,
  FileText,
  Globe as GlobeIcon,
  Languages,
  PenTool,
  Rocket,
  ShieldCheck,
  Sparkles,
  Terminal,
  Clock,
} from 'lucide-react';
import type {
  GlobeNode,
  MedusaNode,
  MedusaPulseEvent,
  OctopusState,
  TentaclePulseEvent,
} from '../types';

interface OctopusStageProps {
  globes: GlobeNode[];
  medusas: MedusaNode[];
  octopusState: OctopusState;
  octopusThought: string;
  tentaclePulses: TentaclePulseEvent[];
  medusaPulses: MedusaPulseEvent[];
  onSelectGlobe: (globe: GlobeNode, initialTab?: 'chat' | 'chatgpt' | 'config') => void;
  onSelectMedusa: (medusa: MedusaNode) => void;
  onMoveGlobe: (globeId: string, posX: number, posY: number) => void;
}

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  'pen-tool': PenTool,
  'code-2': Code2,
  languages: Languages,
  'shield-check': ShieldCheck,
  rocket: Rocket,
  sparkles: Sparkles,
  cpu: Cpu,
  'file-text': FileText,
  terminal: Terminal,
  globe: GlobeIcon,
};

const STAGE_W = 1000;
const STAGE_H = 620;
const OCTO_X = 500;
const OCTO_Y = 305;

interface Pt {
  x: number;
  y: number;
}

interface SuckerPt {
  x: number;
  y: number;
  r: number;
}

function cubicPoint(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function cubicTangent(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const mt = 1 - t;
  return {
    x: 3 * mt * mt * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * mt * mt * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
  };
}

/**
 * Generates a realistic tapering anatomical tentacle polygon path + underside suction cups
 */
function buildTaperingTentacle(
  p0: Pt,
  p1: Pt,
  p2: Pt,
  p3: Pt,
  startHalfW: number,
  endHalfW: number,
  steps = 20,
  suckerSide: 1 | -1 = 1
): { polygonPath: string; centerPath: string; suckers: SuckerPt[] } {
  const leftPts: Pt[] = [];
  const rightPts: Pt[] = [];
  const suckers: SuckerPt[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = cubicPoint(p0, p1, p2, p3, t);
    const tan = cubicTangent(p0, p1, p2, p3, t);
    const len = Math.hypot(tan.x, tan.y) || 1;
    const nx = -tan.y / len;
    const ny = tan.x / len;

    // Smooth anatomical taper (muscle bulge near root, fine whip tip)
    const taper = Math.pow(1 - t, 0.72);
    const halfW = endHalfW + (startHalfW - endHalfW) * taper;

    leftPts.push({ x: pt.x + nx * halfW, y: pt.y + ny * halfW });
    rightPts.push({ x: pt.x - nx * halfW, y: pt.y - ny * halfW });

    if (i >= 3 && i <= steps - 2 && i % 2 === 0) {
      const sRadius = Math.max(1.4, halfW * 0.42);
      suckers.push({
        x: pt.x + nx * suckerSide * (halfW * 0.68),
        y: pt.y + ny * suckerSide * (halfW * 0.68),
        r: sRadius,
      });
    }
  }

  const forward = leftPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const backward = [...rightPts]
    .reverse()
    .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  return {
    polygonPath: `${forward} ${backward} Z`,
    centerPath: `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}, ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`,
    suckers,
  };
}

export const OctopusStage: React.FC<OctopusStageProps> = ({
  globes,
  medusas,
  octopusState,
  octopusThought,
  tentaclePulses,
  medusaPulses,
  onSelectGlobe,
  onSelectMedusa,
  onMoveGlobe,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tick, setTick] = useState(0);
  const [draggingGlobe, setDraggingGlobe] = useState<{
    id: string;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [dragPositions, setDragPositions] = useState<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    let rafId = 0;
    let lastUpdate = 0;
    const loop = (now: number) => {
      if (now - lastUpdate > 32) {
        setTick(now * 0.0018);
        lastUpdate = now;
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const canvas = particleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const particles = Array.from({ length: 64 }, (_, i) => ({
      x: Math.random() * 1400,
      y: Math.random() * 800,
      r: 0.7 + Math.random() * 2.0,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.12 - Math.random() * 0.26,
      hue: i % 3 === 0 ? '56, 189, 248' : i % 3 === 1 ? '167, 139, 250' : '52, 211, 153',
      phase: Math.random() * Math.PI * 2,
    }));

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (rect) {
        canvas.width = rect.width;
        canvas.height = rect.height;
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (time: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      for (const p of particles) {
        p.x += p.vx + Math.sin(time * 0.0007 + p.phase) * 0.14;
        p.y += p.vy;
        if (p.y < -10) p.y = h + 10;
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;

        const alpha = 0.2 + 0.3 * Math.sin(time * 0.002 + p.phase);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.hue}, ${Math.max(0.08, alpha)})`;
        ctx.fill();
      }
      animId = requestAnimationFrame(draw);
    };
    animId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  useEffect(() => {
    if (!draggingGlobe) return;

    const handlePointerMove = (e: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const dx = Math.abs(e.clientX - draggingGlobe.startX);
      const dy = Math.abs(e.clientY - draggingGlobe.startY);
      const moved = draggingGlobe.moved || dx > 5 || dy > 5;
      const px = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
      const py = Math.max(12, Math.min(88, ((e.clientY - rect.top) / rect.height) * 100));

      setDraggingGlobe((prev) => (prev ? { ...prev, moved } : null));
      if (moved) {
        setDragPositions((prev) => ({ ...prev, [draggingGlobe.id]: { x: px, y: py } }));
      }
    };

    const handlePointerUp = () => {
      const pos = dragPositions[draggingGlobe.id];
      if (draggingGlobe.moved && pos) {
        onMoveGlobe(draggingGlobe.id, Math.round(pos.x), Math.round(pos.y));
      } else {
        const g = globes.find((x) => x.id === draggingGlobe.id);
        if (g) onSelectGlobe(g, 'chat');
      }
      setDraggingGlobe(null);
      setDragPositions((prev) => {
        const copy = { ...prev };
        delete copy[draggingGlobe.id];
        return copy;
      });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [draggingGlobe, dragPositions, globes, onMoveGlobe, onSelectGlobe]);

  const activePulseMap = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, TentaclePulseEvent>();
    for (const p of tentaclePulses) {
      if (now - p.timestamp < 3200) {
        map.set(p.globeId, p);
      }
    }
    return map;
  }, [tentaclePulses, tick]);

  const activeMedusaPulseMap = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, MedusaPulseEvent>();
    for (const p of medusaPulses) {
      if (now - p.timestamp < 3200) {
        map.set(p.medusaId, p);
      }
    }
    return map;
  }, [medusaPulses, tick]);

  const getGlobeCoords = (g: GlobeNode) => {
    const override = dragPositions[g.id];
    const px = override ? override.x : g.pos_x;
    const py = override ? override.y : g.pos_y;
    return {
      px,
      py,
      sx: (px / 100) * STAGE_W,
      sy: (py / 100) * STAGE_H,
    };
  };

  const loopArcs = useMemo(() => {
    return medusas
      .filter((m) => m.source_globe_id && m.loop_target_globe_id)
      .map((m) => {
        const src = globes.find((g) => g.id === m.source_globe_id);
        const dst = globes.find((g) => g.id === m.loop_target_globe_id);
        if (!src || !dst) return null;
        return { medusa: m, src, dst };
      })
      .filter((x): x is { medusa: MedusaNode; src: GlobeNode; dst: GlobeNode } => x !== null);
  }, [medusas, globes]);

  const isThinking = octopusState === 'thinking_pencil';
  const isDispatching = octopusState === 'dispatching';

  // Sculpted lower free-swimming tentacles for realistic anatomical octopus silhouette
  const lowerAnatomicalArms = useMemo(() => {
    const configs = [
      { root: { x: -34, y: 24 }, c1: { x: -72, y: 52 }, c2: { x: -94, y: 88 }, tip: { x: -64, y: 112 }, side: 1 as const, phase: 0.2 },
      { root: { x: -20, y: 28 }, c1: { x: -42, y: 68 }, c2: { x: -58, y: 108 }, tip: { x: -30, y: 126 }, side: 1 as const, phase: 1.1 },
      { root: { x: -6, y: 30 }, c1: { x: -16, y: 74 }, c2: { x: -8, y: 115 }, tip: { x: 10, y: 132 }, side: -1 as const, phase: 2.0 },
      { root: { x: 14, y: 29 }, c1: { x: 34, y: 72 }, c2: { x: 42, y: 110 }, tip: { x: 64, y: 120 }, side: -1 as const, phase: 2.8 },
      { root: { x: 32, y: 24 }, c1: { x: 68, y: 58 }, c2: { x: 96, y: 82 }, tip: { x: 82, y: 108 }, side: -1 as const, phase: 3.7 },
    ];
    return configs.map((cfg, i) => {
      const sway1 = Math.sin(tick * 1.15 + cfg.phase) * 10;
      const sway2 = Math.cos(tick * 1.35 + cfg.phase) * 12;
      return buildTaperingTentacle(
        cfg.root,
        { x: cfg.c1.x + sway1, y: cfg.c1.y },
        { x: cfg.c2.x - sway2, y: cfg.c2.y + sway1 * 0.4 },
        { x: cfg.tip.x + sway2 * 0.7, y: cfg.tip.y },
        11.5 - i * 0.4,
        1.8,
        18,
        cfg.side
      );
    });
  }, [tick]);

  // Pencil-holding muscular front-left tentacle
  const pencilArm = useMemo(() => {
    const writeOffset = isThinking ? Math.sin(tick * 5) * 3 : Math.sin(tick * 1.2) * 2;
    return buildTaperingTentacle(
      { x: -30, y: 14 },
      { x: -56, y: 22 + writeOffset },
      { x: -74, y: 12 + writeOffset },
      { x: -64, y: -12 + writeOffset },
      11.5,
      3.5,
      16,
      1
    );
  }, [tick, isThinking]);

  const octoBobY = OCTO_Y + Math.sin(tick * 0.85) * 5;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none bg-[radial-gradient(ellipse_at_center,#0d1f44_0%,#071127_52%,#040814_100%)]"
    >
      {/* Ambient Abyssal Grid & Radial Glows */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 48%, rgba(34,211,238,0.22), transparent 46%), linear-gradient(to right, rgba(56,189,248,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.06) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 48px 48px, 48px 48px',
        }}
      />

      {/* Plankton Particle Canvas */}
      <canvas ref={particleCanvasRef} className="pointer-events-none absolute inset-0 w-full h-full" />

      {/* Octopus Thought Banner */}
      <div className="pointer-events-none absolute top-3 left-4 z-20 max-w-md">
        <div className="backdrop-blur-md bg-slate-950/65 border border-cyan-500/25 rounded-xl px-3.5 py-2 shadow-lg">
          <div className="flex items-center gap-2 text-[11px] font-medium text-cyan-300">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                octopusState === 'error'
                  ? 'bg-rose-400'
                  : octopusState === 'thinking_pencil'
                  ? 'bg-amber-300 animate-ping'
                  : octopusState === 'dispatching' || octopusState === 'listening_medusa'
                  ? 'bg-cyan-400 animate-pulse'
                  : 'bg-emerald-400'
              }`}
            />
            <span>
              {octopusState === 'thinking_pencil'
                ? 'El Pulpo está trazando la estrategia con su lápiz luminoso'
                : octopusState === 'dispatching'
                ? 'El Pulpo transmite orden por tentáculo hacia ChatGPT'
                : octopusState === 'listening_medusa'
                ? 'Enjambre de Medusas en circuito activo'
                : octopusState === 'completed'
                ? 'Ciclo de orquestación completado'
                : octopusState === 'error'
                ? 'Alerta en el flujo de trabajo'
                : 'El Pulpo — Núcleo Estratégico en espera'}
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-0.5 line-clamp-2 leading-snug">{octopusThought}</p>
        </div>
      </div>

      {/* Main SVG Tentacles, Loop Arcs, and Realistic Sculpted Octopus */}
      <svg
        viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none z-10"
      >
        <defs>
          {/* Volumetric Octopus Skin Gradients */}
          <radialGradient id="octoMantleGrad" cx="42%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#a5f3fc" stopOpacity="0.96" />
            <stop offset="28%" stopColor="#38bdf8" stopOpacity="0.88" />
            <stop offset="68%" stopColor="#6366f1" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.98" />
          </radialGradient>

          <radialGradient id="octoFaceGrad" cx="50%" cy="40%" r="65%">
            <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.88" />
            <stop offset="55%" stopColor="#4f46e5" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.98" />
          </radialGradient>

          <linearGradient id="octoArmGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.92" />
            <stop offset="50%" stopColor="#6366f1" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.95" />
          </linearGradient>

          <radialGradient id="suckerGrad" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="60%" stopColor="#67e8f9" />
            <stop offset="100%" stopColor="#312e81" />
          </radialGradient>

          <linearGradient id="pencilBodyGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0284c7" />
            <stop offset="45%" stopColor="#67e8f9" />
            <stop offset="100%" stopColor="#7c3aed" />
          </linearGradient>

          <filter id="neonGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter id="softAura" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="12" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <marker
            id="loopArrow"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#fbbf24" />
          </marker>
        </defs>

        {/* Correction Loop Arcs (e.g. G4 -> G1) */}
        {loopArcs.map(({ medusa, src, dst }, idx) => {
          const s = getGlobeCoords(src);
          const d = getGlobeCoords(dst);
          const midX = (s.sx + d.sx) / 2;
          const midY = Math.min(s.sy, d.sy) - 95 - idx * 20;
          const pathD = `M ${s.sx} ${s.sy} Q ${midX} ${Math.max(24, midY)} ${d.sx} ${d.sy}`;
          const isLoopActive = medusa.current_iteration > 0 || medusa.status === 'notifying_octopus';
          return (
            <g key={`loop-${medusa.id}`}>
              <path
                d={pathD}
                fill="none"
                stroke="#fbbf24"
                strokeOpacity={isLoopActive ? 0.78 : 0.25}
                strokeWidth={isLoopActive ? 2.4 : 1.4}
                strokeDasharray="7 6"
                markerEnd="url(#loopArrow)"
                className={isLoopActive ? 'animate-energy-dash' : ''}
              />
              <text
                x={midX}
                y={Math.max(22, (s.sy + d.sy) / 2 - 55)}
                textAnchor="middle"
                fill="#fcd34d"
                fontSize="11"
                opacity={isLoopActive ? 0.95 : 0.55}
              >
                {`Bucle ${src.id} → ${dst.id}`}
              </text>
            </g>
          );
        })}

        {/* Organic Tapering Tentacles connecting El Pulpo to each Globe */}
        {globes.map((g, idx) => {
          const { sx, sy } = getGlobeCoords(g);
          const rootAngle = Math.atan2(sy - octoBobY, sx - OCTO_X);
          const rootX = OCTO_X + Math.cos(rootAngle) * 26;
          const rootY = octoBobY + 12 + Math.sin(rootAngle) * 14;

          const wave1 = Math.sin(tick + idx * 1.3) * 24;
          const wave2 = Math.cos(tick * 1.15 + idx * 0.9) * 22;
          const dx = sx - rootX;
          const dy = sy - rootY;
          const c1x = rootX + dx * 0.3 + wave1;
          const c1y = rootY + dy * 0.16 - wave2;
          const c2x = rootX + dx * 0.68 - wave2;
          const c2y = rootY + dy * 0.82 + wave1;

          const tentacle = buildTaperingTentacle(
            { x: rootX, y: rootY },
            { x: c1x, y: c1y },
            { x: c2x, y: c2y },
            { x: sx, y: sy },
            11.5,
            2.2,
            22,
            sx < OCTO_X ? 1 : -1
          );

          const pulse = activePulseMap.get(g.id);
          const isActive = g.status === 'processing' || Boolean(pulse);
          const strokeColor = pulse ? pulse.color : g.accent_color;

          return (
            <g key={`tentacle-${g.id}`}>
              {/* Muscular tapering tentacle silhouette */}
              <path
                d={tentacle.polygonPath}
                fill="url(#octoArmGrad)"
                fillOpacity={isActive ? 0.58 : 0.28}
                stroke={isActive ? strokeColor : '#67e8f9'}
                strokeOpacity={isActive ? 0.9 : 0.4}
                strokeWidth={isActive ? 1.6 : 0.9}
              />

              {/* Subtle bioluminescent suction cups along the tentacle */}
              {tentacle.suckers.map((s, sIdx) => (
                <circle
                  key={`s-${g.id}-${sIdx}`}
                  cx={s.x}
                  cy={s.y}
                  r={s.r}
                  fill="url(#suckerGrad)"
                  fillOpacity={isActive ? 0.85 : 0.45}
                />
              ))}

              {/* Traveling energy pulse along tentacle centerline */}
              {isActive && (
                <>
                  <path
                    d={tentacle.centerPath}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={2.2}
                    strokeDasharray="10 14"
                    strokeLinecap="round"
                    className="animate-energy-dash"
                    filter="url(#neonGlow)"
                  />
                  <circle r="5.5" fill={strokeColor} filter="url(#neonGlow)">
                    <animateMotion
                      dur={pulse?.direction === 'globe_to_octopus' ? '1.1s' : '1.4s'}
                      repeatCount="indefinite"
                      path={tentacle.centerPath}
                      keyPoints={pulse?.direction === 'globe_to_octopus' ? '1;0' : '0;1'}
                      keyTimes="0;1"
                    />
                  </circle>
                </>
              )}
            </g>
          );
        })}

        {/* Central Realistic Anatomical Octopus ("El Pulpo") */}
        <g transform={`translate(${OCTO_X}, ${octoBobY})`}>
          {/* Deep Volumetric Abyssal Glow Halo */}
          <circle
            cx="0"
            cy="-16"
            r={isThinking ? 102 : isDispatching ? 92 : 82}
            fill={isThinking ? 'rgba(251, 191, 36, 0.08)' : 'rgba(34, 211, 238, 0.07)'}
            stroke={isThinking ? '#fbbf24' : '#22d3ee'}
            strokeOpacity={isThinking ? 0.35 : 0.14}
            strokeWidth="1.2"
            strokeDasharray="6 6"
            filter="url(#softAura)"
          />

          {/* Lower Sculpted Anatomical Arms with Suction Cups */}
          {lowerAnatomicalArms.map((arm, idx) => (
            <g key={`lower-arm-${idx}`}>
              <path
                d={arm.polygonPath}
                fill="url(#octoArmGrad)"
                stroke="#67e8f9"
                strokeOpacity="0.55"
                strokeWidth="1.1"
              />
              {arm.suckers.map((s, sIdx) => (
                <g key={`ls-${idx}-${sIdx}`}>
                  <circle cx={s.x} cy={s.y} r={s.r} fill="url(#suckerGrad)" opacity="0.92" />
                  <circle cx={s.x} cy={s.y} r={s.r * 0.45} fill="#0f172a" opacity="0.65" />
                </g>
              ))}
            </g>
          ))}

          {/* Holographic Blueprint Tablet floating in front-left */}
          <g transform="translate(-122, 22) rotate(-8)">
            <polygon
              points="0,20 88,0 112,54 24,74"
              fill="rgba(14, 165, 233, 0.18)"
              stroke="#38bdf8"
              strokeOpacity={isThinking ? 0.98 : 0.52}
              strokeWidth="1.5"
              filter="url(#neonGlow)"
            />
            <polygon points="6,23 84,6 105,50 27,68" fill="none" stroke="#67e8f9" strokeOpacity="0.25" strokeWidth="0.8" />
            {/* Mini flowchart diagram inside tablet */}
            <rect x="20" y="24" width="18" height="10" rx="2" fill="rgba(34,211,238,0.2)" stroke="#67e8f9" strokeWidth="1.2" />
            <rect x="54" y="16" width="18" height="10" rx="2" fill="rgba(192,132,252,0.2)" stroke="#c084fc" strokeWidth="1.2" />
            <rect x="46" y="42" width="20" height="10" rx="2" fill="rgba(52,211,153,0.2)" stroke="#34d399" strokeWidth="1.2" />
            <path d="M 38 29 L 54 21 M 63 26 L 56 42" stroke="#7dd3fc" strokeWidth="1.2" />
          </g>

          {/* Sculpted Organic Octopus Head & Bulbous Mantle */}
          <g filter="url(#neonGlow)">
            {/* Upper Pear-Shaped Bioluminescent Mantle */}
            <path
              d="M -38 4
                 C -48 -14, -58 -36, -48 -62
                 C -38 -88, -18 -98, 0 -98
                 C 18 -98, 38 -88, 48 -62
                 C 58 -36, 48 -14, 38 4
                 C 44 16, 36 32, 20 34
                 C 8 36, -8 36, -20 34
                 C -36 32, -44 16, -38 4 Z"
              fill="url(#octoMantleGrad)"
              stroke="#67e8f9"
              strokeWidth="1.5"
            />

            {/* Cheek / Face Sculpted Contour */}
            <path
              d="M -32 8 C -28 28, 28 28, 32 8 C 22 18, -22 18, -32 8 Z"
              fill="url(#octoFaceGrad)"
              opacity="0.7"
            />

            {/* Natural Skin Specular Highlights & Chromatophore Spots */}
            <ellipse cx="-18" cy="-68" rx="12" ry="6" transform="rotate(-24 -18 -68)" fill="#ffffff" opacity="0.22" />
            <circle cx="-34" cy="-42" r="2.2" fill="#a5f3fc" opacity="0.4" />
            <circle cx="-28" cy="-54" r="1.6" fill="#c084fc" opacity="0.45" />
            <circle cx="33" cy="-46" r="2.4" fill="#a5f3fc" opacity="0.4" />
            <circle cx="26" cy="-58" r="1.5" fill="#c084fc" opacity="0.45" />
            <circle cx="36" cy="-30" r="1.8" fill="#67e8f9" opacity="0.35" />

            {/* Intricate Glowing Neural Brain Circuitry inside Cranium */}
            <g
              stroke={isThinking ? '#fde047' : '#a5f3fc'}
              strokeWidth="1.5"
              fill="none"
              opacity={isThinking ? 1 : 0.72}
              strokeLinecap="round"
            >
              {/* Left hemisphere neural folds */}
              <path d="M -4 -78 C -18 -78, -30 -66, -28 -50 C -26 -38, -14 -32, -5 -34" />
              <path d="M -10 -66 C -20 -62, -22 -48, -12 -44" />
              <path d="M -24 -56 L -34 -50" />
              {/* Right hemisphere neural folds */}
              <path d="M 4 -78 C 18 -78, 30 -66, 28 -50 C 26 -38, 14 -32, 5 -34" />
              <path d="M 10 -66 C 20 -62, 22 -48, 12 -44" />
              <path d="M 24 -56 L 34 -50" />
              {/* Central neural spine */}
              <path d="M 0 -84 L 0 -30" strokeDasharray="3 3" />
              <circle cx="-18" cy="-58" r="2.6" fill={isThinking ? '#fde047' : '#67e8f9'} />
              <circle cx="18" cy="-58" r="2.6" fill={isThinking ? '#fde047' : '#67e8f9'} />
              <circle cx="-12" cy="-42" r="2.2" fill={isThinking ? '#fbbf24' : '#c084fc'} />
              <circle cx="12" cy="-42" r="2.2" fill={isThinking ? '#fbbf24' : '#c084fc'} />
              <circle cx="0" cy="-52" r="3.2" fill={isThinking ? '#f472b6' : '#a78bfa'} />
            </g>

            {/* Protruding Cephalopod Brow Ridges */}
            <path d="M -33 -4 C -26 -14, -14 -12, -10 -4" fill="none" stroke="#a5f3fc" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
            <path d="M 33 -4 C 26 -14, 14 -12, 10 -4" fill="none" stroke="#a5f3fc" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />

            {/* Realistic Expressive Octopus Eyes (Horizontal Slit Pupils + Catchlights) */}
            <g transform="translate(-20, 4)">
              <ellipse cx="0" cy="0" rx="10.5" ry="7.2" fill="#06142e" stroke="#67e8f9" strokeWidth="1.3" />
              <ellipse cx="0" cy="0" rx="7.5" ry="5" fill="#1e3a8a" />
              {/* Authentic horizontal cephalopod slit pupil */}
              <rect x="-5.5" y="-1.6" width="11" height="3.2" rx="1.6" fill="#020617" />
              <circle cx="-3" cy="-2" r="1.6" fill="#ffffff" opacity="0.9" />
            </g>
            <g transform="translate(20, 4)">
              <ellipse cx="0" cy="0" rx="10.5" ry="7.2" fill="#06142e" stroke="#67e8f9" strokeWidth="1.3" />
              <ellipse cx="0" cy="0" rx="7.5" ry="5" fill="#1e3a8a" />
              <rect x="-5.5" y="-1.6" width="11" height="3.2" rx="1.6" fill="#020617" />
              <circle cx="-3" cy="-2" r="1.6" fill="#ffffff" opacity="0.9" />
            </g>
          </g>

          {/* Muscular Tentacle Holding the 3D Glowing Stylus/Pencil */}
          <path d={pencilArm.polygonPath} fill="url(#octoArmGrad)" stroke="#67e8f9" strokeWidth="1.2" />
          {pencilArm.suckers.map((s, sIdx) => (
            <circle key={`ps-${sIdx}`} cx={s.x} cy={s.y} r={s.r} fill="url(#suckerGrad)" opacity="0.88" />
          ))}

          {/* 3D Glowing Stylus / Pencil */}
          <g transform="translate(-68, -10)" className={isThinking ? 'animate-pencil-write' : ''}>
            <g transform="rotate(-36)">
              {/* Stylus shaft */}
              <rect
                x="-4.5"
                y="-40"
                width="9"
                height="50"
                rx="2.5"
                fill="url(#pencilBodyGrad)"
                stroke="#a5f3fc"
                strokeWidth="1.2"
              />
              {/* Metallic collar */}
              <rect x="-4.5" y="6" width="9" height="4" fill="#cbd5e1" />
              {/* Nib */}
              <polygon points="-4.5,10 4.5,10 0,25" fill="#fef08a" />
              {/* Glowing tip & writing sparks */}
              <circle
                cx="0"
                cy="25"
                r={isThinking ? 7 : 3.2}
                fill={isThinking ? '#fde047' : '#67e8f9'}
                opacity={isThinking ? 0.95 : 0.65}
                filter="url(#neonGlow)"
              />
              {isThinking && (
                <>
                  <circle cx="-8" cy="28" r="1.8" fill="#67e8f9" />
                  <circle cx="9" cy="26" r="1.5" fill="#f472b6" />
                </>
              )}
            </g>
          </g>

          <text x="0" y="146" textAnchor="middle" fill="#cbd5e1" fontSize="13" fontWeight="600">
            El Pulpo (IA Arquitecta)
          </text>
        </g>
      </svg>

      {/* Swimming Bioluminescent Medusas Layer */}
      {medusas.map((m, idx) => {
        const pulseEvent = activeMedusaPulseMap.get(m.id);
        const targetGlobe = globes.find((g) => g.id === m.target_globe_id);
        const srcGlobe = globes.find((g) => g.id === m.source_globe_id);

        let anchorX = m.pos_x;
        let anchorY = m.pos_y;

        if (m.status === 'notifying_octopus') {
          anchorX = 43 + (idx % 2 === 0 ? -4 : 4);
          anchorY = 39 + (idx % 3) * 7;
        } else if (m.status === 'collecting' && srcGlobe) {
          anchorX = (50 + srcGlobe.pos_x) / 2;
          anchorY = (50 + srcGlobe.pos_y) / 2;
        } else if ((m.status === 'waiting_delay' || m.status === 'waiting_dep') && targetGlobe) {
          anchorX = (50 + targetGlobe.pos_x) / 2;
          anchorY = (50 + targetGlobe.pos_y) / 2;
        } else if (targetGlobe) {
          anchorX = 50 + (targetGlobe.pos_x - 50) * 0.56;
          anchorY = 50 + (targetGlobe.pos_y - 50) * 0.56;
        }

        const swimX = anchorX + Math.sin(tick * 0.75 + idx * 1.9) * 2.1;
        const swimY = anchorY + Math.cos(tick * 0.95 + idx * 1.4) * 2.4;

        const isBusy = ['waiting_delay', 'waiting_dep', 'collecting', 'notifying_octopus', 'swimming'].includes(
          m.status
        );
        const bellColor =
          m.status === 'waiting_delay'
            ? '#fbbf24'
            : m.status === 'notifying_octopus'
            ? '#38bdf8'
            : m.status === 'collecting'
            ? '#34d399'
            : m.status === 'error'
            ? '#fb7185'
            : '#c084fc';

        return (
          <button
            key={m.id}
            type="button"
            onClick={() => onSelectMedusa(m)}
            style={{
              left: `${swimX}%`,
              top: `${swimY}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className="group absolute z-20 flex flex-col items-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-xl p-1 transition-[left,top] duration-700 ease-out"
            title={`${m.name} — Click para inspeccionar regla`}
          >
            {(isBusy || pulseEvent) && (
              <span
                className="absolute -inset-2 rounded-full opacity-40 animate-ping pointer-events-none"
                style={{ backgroundColor: bellColor }}
              />
            )}

            <div className="relative animate-jellyfish-pulse">
              <svg width="48" height="52" viewBox="0 0 48 52" className="drop-shadow-[0_0_10px_rgba(167,139,250,0.65)]">
                <defs>
                  <radialGradient id={`med-${m.id}`} cx="50%" cy="28%" r="72%">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
                    <stop offset="50%" stopColor={bellColor} stopOpacity="0.88" />
                    <stop offset="100%" stopColor="#312e81" stopOpacity="0.45" />
                  </radialGradient>
                </defs>
                {/* Delicate oral arms & trailing tentacles */}
                <path
                  d="M 14 23 Q 10 36 15 49 M 20 24 Q 23 37 19 50 M 28 24 Q 25 37 29 50 M 34 23 Q 38 36 33 49"
                  fill="none"
                  stroke={bellColor}
                  strokeWidth="1.5"
                  strokeOpacity="0.85"
                  strokeLinecap="round"
                />
                {/* Translucent sculpted bell + inner ribs */}
                <path
                  d="M 7 23 C 7 6, 41 6, 41 23 C 34 27, 14 27, 7 23 Z"
                  fill={`url(#med-${m.id})`}
                  stroke={bellColor}
                  strokeWidth="1.4"
                />
                <path
                  d="M 16 23 C 16 12, 32 12, 32 23"
                  fill="none"
                  stroke="#ffffff"
                  strokeOpacity="0.4"
                  strokeWidth="1"
                />
              </svg>

              {m.status === 'waiting_delay' && m.delay_seconds > 0 && (
                <span className="absolute -top-1 -right-2 flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-400/50 text-[10px] font-mono text-amber-200 tabular-nums">
                  <Clock className="w-2.5 h-2.5" />
                  {m.delay_seconds}s
                </span>
              )}
            </div>

            <span className="mt-0.5 px-2 py-0.5 rounded bg-slate-950/80 border border-slate-700/70 text-[11px] font-medium text-slate-200 whitespace-nowrap group-hover:border-cyan-400/70 group-hover:text-cyan-200 transition-colors">
              {m.name}
            </span>
          </button>
        );
      })}

      {/* 3D Glass Globes Layer (ChatGPT Independent Instances) */}
      {globes.map((g, idx) => {
        const IconComp = ICON_MAP[g.icon] || Sparkles;
        const override = dragPositions[g.id];
        const leftPct = override ? override.x : g.pos_x;
        const topPct = override ? override.y : g.pos_y;
        const isSessionConnected = g.session_status === 'connected';

        const statusLabel =
          g.status === 'processing'
            ? 'Procesando en IA'
            : g.status === 'waiting'
            ? 'En espera'
            : g.status === 'completed'
            ? 'Completado'
            : g.status === 'error'
            ? 'Error'
            : isSessionConnected
            ? 'Sesión vinculada'
            : 'IA Aislada Lista';

        const ringColor =
          g.status === 'waiting'
            ? '#fbbf24'
            : g.status === 'completed'
            ? '#34d399'
            : g.status === 'error'
            ? '#f43f5e'
            : g.accent_color;

        return (
          <div
            key={g.id}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              e.stopPropagation();
              setDraggingGlobe({
                id: g.id,
                startX: e.clientX,
                startY: e.clientY,
                moved: false,
              });
            }}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              transform: 'translate(-50%, -50%)',
              animationDelay: `${idx * 0.4}s`,
            }}
            className="absolute z-30 flex flex-col items-center cursor-grab active:cursor-grabbing group"
          >
            <div className={`relative flex items-center justify-center ${draggingGlobe?.id === g.id ? '' : 'animate-globe-float'}`}>
              {g.status === 'processing' && (
                <>
                  <div
                    className="absolute -inset-3.5 rounded-full border-2 border-dashed animate-spin-slow pointer-events-none"
                    style={{ borderColor: ringColor }}
                  />
                  <div
                    className="absolute -inset-2 rounded-full border border-t-transparent animate-spin-reverse pointer-events-none"
                    style={{ borderColor: '#ffffff', opacity: 0.7 }}
                  />
                </>
              )}

              {g.status === 'waiting' && (
                <div
                  className="absolute -inset-2.5 rounded-full border-2 animate-pulse pointer-events-none"
                  style={{ borderColor: '#fbbf24', boxShadow: '0 0 18px rgba(251, 191, 36, 0.45)' }}
                />
              )}

              {g.status === 'completed' && (
                <div
                  className="absolute -inset-2.5 rounded-full border-2 pointer-events-none"
                  style={{ borderColor: '#34d399', boxShadow: '0 0 22px rgba(52, 211, 153, 0.55)' }}
                />
              )}

              {/* 3D Translucent Glass Sphere */}
              <div
                className="relative w-20 h-20 md:w-24 md:h-24 rounded-full flex flex-col items-center justify-center backdrop-blur-md transition-transform duration-200 group-hover:scale-105"
                style={{
                  background: `radial-gradient(circle at 30% 28%, rgba(255,255,255,0.28), rgba(15,23,42,0.55) 55%, rgba(2,6,23,0.88) 100%)`,
                  border: `1.5px solid ${ringColor}`,
                  boxShadow: `inset 0 0 22px ${ringColor}40, 0 0 24px ${ringColor}33`,
                }}
              >
                <div className="pointer-events-none absolute top-2 left-3.5 w-7 h-3.5 rounded-full bg-white/30 blur-[1px] -rotate-25" />

                <IconComp
                  className="w-6 h-6 md:w-7 md:h-7 mb-1 transition-colors"
                  style={{ color: ringColor }}
                />
                <span className="text-[11px] font-mono font-semibold text-white tracking-tight">{g.id}</span>
              </div>
            </div>

            {/* Label & Status */}
            <div className="mt-2 flex flex-col items-center text-center gap-0.5">
              <span className="px-2.5 py-0.5 rounded-md bg-slate-950/85 border border-slate-700/70 text-xs font-semibold text-slate-100 whitespace-nowrap shadow-md group-hover:border-cyan-400/70 transition-colors">
                {g.name}
              </span>
              {g.status !== 'idle' && (
                <span
                  className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-950/85"
                  style={{ color: ringColor }}
                >
                  {statusLabel}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
