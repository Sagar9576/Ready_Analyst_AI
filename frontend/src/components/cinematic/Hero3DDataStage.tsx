import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Layers, Sparkles, TrendingUp } from 'lucide-react';

interface AnimatedThreeBarLogoProps {
  className?: string;
  animateOnMount?: boolean;
  size?: number;
}

/**
 * Animated 3-bar ascending Ready Analyst AI brand mark matching /logo.jpg.
 * Uses GSAP to choreograph the three ascending emerald bars on mount.
 */
export const AnimatedThreeBarLogo: React.FC<AnimatedThreeBarLogoProps> = ({
  className = '',
  animateOnMount = true,
  size = 44,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!animateOnMount || !svgRef.current) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.from('.ra-logo-bar', {
        scaleY: 0,
        opacity: 0,
        transformOrigin: 'bottom center',
        duration: 0.75,
        stagger: 0.14,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
    }, svgRef);

    return () => ctx.revert();
  }, [animateOnMount]);

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Ready Analyst AI Logo"
    >
      <defs>
        <linearGradient id="raBar1" x1="10" y1="56" x2="22" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8CC69F" />
          <stop offset="100%" stopColor="#B8DEC4" />
        </linearGradient>
        <linearGradient id="raBar2" x1="26" y1="56" x2="38" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1B7F5C" />
          <stop offset="100%" stopColor="#3DA47D" />
        </linearGradient>
        <linearGradient id="raBar3" x1="42" y1="56" x2="54" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E4432" />
          <stop offset="100%" stopColor="#176148" />
        </linearGradient>
      </defs>
      {/* Bar 1 (Left, Mint) */}
      <path
        className="ra-logo-bar"
        d="M10 38C10 33.5817 13.5817 30 18 30H22V48C22 52.4183 18.4183 56 14 56H10V38Z"
        fill="url(#raBar1)"
      />
      {/* Bar 2 (Middle, Emerald) */}
      <path
        className="ra-logo-bar"
        d="M26 26C26 21.5817 29.5817 18 34 18H38V48C38 52.4183 34.4183 56 30 56H26V26Z"
        fill="url(#raBar2)"
      />
      {/* Bar 3 (Right, Forest Green) */}
      <path
        className="ra-logo-bar"
        d="M42 16C42 11.5817 45.5817 8 50 8H54V48C54 52.4183 50.4183 56 46 56H42V16Z"
        fill="url(#raBar3)"
      />
    </svg>
  );
};

type StageMode = 'raw' | 'mesh' | 'sculpture';

interface Point3D {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  color: string;
  size: number;
  group: number;
}

const STAGE_META: Record<
  StageMode,
  {
    label: string;
    subtitle: string;
    metricLabel: string;
    metricValue: string;
    badge: string;
  }
> = {
  raw: {
    label: '01 Raw Stream',
    subtitle: 'Unstructured rows, nulls & duplicates detected in real time',
    metricLabel: 'Detected Anomalies',
    metricValue: '63 dupes · 14 outliers',
    badge: 'Ingestion',
  },
  mesh: {
    label: '02 AI Lattice',
    subtitle: '4 autonomous AI agents for cleaning, EDA, statistics & reporting',
    metricLabel: 'Correlation Signal',
    metricValue: 'r = 0.93 · p < 0.001',
    badge: '4-Agent Core',
  },
  sculpture: {
    label: '03 Intelligence',
    subtitle: 'Structured executive KPIs & Ready Dash visualizations',
    metricLabel: 'Audited Quality',
    metricValue: '96.4 / 100 · +18.4%',
    badge: 'Board Ready',
  },
};

function computeTargets(count: number, mode: StageMode): { tx: number; ty: number; tz: number }[] {
  const targets: { tx: number; ty: number; tz: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    if (mode === 'raw') {
      // Scattered chaotic cloud
      const angle = i * 2.39996;
      const radius = 0.35 + ((i * 17) % 100) / 145;
      targets.push({
        tx: Math.cos(angle) * radius * 1.45,
        ty: (((i * 29) % 100) / 50 - 1) * 0.85,
        tz: Math.sin(angle) * radius,
      });
    } else if (mode === 'mesh') {
      // Structured 3D spherical-lattice orbital grid
      const cols = 12;
      const row = Math.floor(i / cols);
      const col = i % cols;
      const rows = Math.ceil(count / cols);
      const u = (col / (cols - 1) - 0.5) * 2.4;
      const v = (row / Math.max(1, rows - 1) - 0.5) * 1.4;
      const wave = Math.sin(u * 2.1 + v * 1.6) * 0.35;
      targets.push({ tx: u, ty: v * 0.85 + wave * 0.4, tz: wave });
    } else {
      // Ascending 3-bar 3D Ready Analyst AI sculpture
      const bar = i % 3;
      const idxInBar = Math.floor(i / 3);
      const perBar = Math.ceil(count / 3);
      const frac = idxInBar / Math.max(1, perBar - 1);
      const barX = (bar - 1) * 0.82;
      const maxH = bar === 0 ? 0.65 : bar === 1 ? 1.15 : 1.65;
      const colOffset = ((idxInBar % 4) - 1.5) * 0.14;
      const depthOffset = ((Math.floor(idxInBar / 4) % 3) - 1) * 0.16;
      targets.push({
        tx: barX + colOffset,
        ty: 0.78 - frac * maxH,
        tz: depthOffset + (bar - 1) * 0.08,
      });
    }
  }
  return targets;
}

/**
 * Cursor-responsive, 3D-projected interactive data visualization stage.
 * Uses pure HTML5 2D Canvas 3D projection + CSS 3D perspective planes for
 * crisp 60fps performance on ordinary laptops without heavy WebGL overhead.
 */
export const Hero3DDataStage: React.FC = React.memo(() => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<StageMode>('sculpture');
  const modeRef = useRef<StageMode>(mode);
  const pointerRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const rectRef = useRef<DOMRect | null>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const handlePointerEnter = () => {
    if (containerRef.current) {
      rectRef.current = containerRef.current.getBoundingClientRect();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = rectRef.current || containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    rectRef.current = rect;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    pointerRef.current.tx = nx;
    pointerRef.current.ty = ny;
    if (stageRef.current) {
      stageRef.current.style.transform = `rotateX(${(-ny * 4.5).toFixed(2)}deg) rotateY(${(nx * 5.5).toFixed(2)}deg)`;
    }
  };

  const handlePointerLeave = () => {
    rectRef.current = null;
    pointerRef.current.tx = 0;
    pointerRef.current.ty = 0;
    if (stageRef.current) {
      stageRef.current.style.transform = 'rotateX(0deg) rotateY(0deg)';
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const POINT_COUNT = 48;
    const palette = ['#174B3A', '#2E8060', '#4D8B72', '#D8A76A', '#7FA99B'];
    const initialTargets = computeTargets(POINT_COUNT, modeRef.current);
    const points: Point3D[] = initialTargets.map((t, i) => ({
      x: t.tx,
      y: t.ty,
      z: t.tz,
      tx: t.tx,
      ty: t.ty,
      tz: t.tz,
      color: palette[i % palette.length],
      size: i % 3 === 2 ? 4.4 : i % 3 === 1 ? 3.5 : 2.8,
      group: i % 3,
    }));

    let lastMode: StageMode = modeRef.current;
    let rafId = 0;
    let isVisible = true;
    let time = 0;

    const resize = () => {
      rectRef.current = null;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let lastFrameTime = 0;
    const startLoop = () => {
      if (!rafId && isVisible) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };
    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(container);

    const renderFrame = (now = 0) => {
      rafId = 0;
      if (!isVisible) return;
      if (now - lastFrameTime >= 33) {
        lastFrameTime = now;
        if (lastMode !== modeRef.current) {
          lastMode = modeRef.current;
          const next = computeTargets(POINT_COUNT, lastMode);
          for (let i = 0; i < POINT_COUNT; i++) {
            points[i].tx = next[i].tx;
            points[i].ty = next[i].ty;
            points[i].tz = next[i].tz;
          }
        }

        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        ctx.clearRect(0, 0, w, h);

        // Smooth pointer inertia
        pointerRef.current.x += (pointerRef.current.tx - pointerRef.current.x) * 0.08;
        pointerRef.current.y += (pointerRef.current.ty - pointerRef.current.y) * 0.08;

        if (!reduced) {
          time += 0.011;
        }

        const rotY = pointerRef.current.x * 0.65 + Math.sin(time * 0.55) * 0.24;
        const rotX = -pointerRef.current.y * 0.38 + 0.16;
        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);

        // Subtle perspective grid floor
        ctx.strokeStyle = 'rgba(23, 75, 58, 0.08)';
        ctx.lineWidth = 1;
        const gridY = h * 0.82;
        for (let g = -5; g <= 5; g++) {
          const xTop = w * 0.5 + g * (w * 0.055) + pointerRef.current.x * 14;
          const xBot = w * 0.5 + g * (w * 0.115) + pointerRef.current.x * 28;
          ctx.beginPath();
          ctx.moveTo(xTop, gridY - 34);
          ctx.lineTo(xBot, gridY + 42);
          ctx.stroke();
        }
        for (let r = 0; r < 4; r++) {
          const yLine = gridY - 34 + r * 24;
          ctx.beginPath();
          ctx.moveTo(w * 0.1, yLine);
          ctx.lineTo(w * 0.9, yLine);
          ctx.stroke();
        }

        // Morph & project 3D points
        const scale = Math.min(w, h) * 0.36;
        const fov = 3.4;
        const projected: { sx: number; sy: number; sz: number; p: Point3D }[] = [];

        for (let i = 0; i < POINT_COUNT; i++) {
          const p = points[i];
          const ease = reduced ? 1 : 0.085;
          p.x += (p.tx - p.x) * ease;
          p.y += (p.ty - p.y) * ease;
          p.z += (p.tz - p.z) * ease;

          const bob = reduced ? 0 : Math.sin(time * 1.6 + i * 0.35) * 0.025;
          const py = p.y + bob;

          // Rotate around Y then X
          const x1 = p.x * cosY - p.z * sinY;
          const z1 = p.x * sinY + p.z * cosY;
          const y2 = py * cosX - z1 * sinX;
          const z2 = py * sinX + z1 * cosX;

          const persp = fov / (fov + z2 + 1.2);
          const sx = w * 0.5 + x1 * scale * persp;
          const sy = h * 0.48 + y2 * scale * persp;
          projected.push({ sx, sy, sz: z2, p });
        }

        // Draw connecting edges between nearby structured nodes
        ctx.lineWidth = 1;
        for (let i = 0; i < projected.length; i++) {
          const a = projected[i];
          for (let j = i + 1; j < Math.min(i + 9, projected.length); j++) {
            const b = projected[j];
            if (lastMode === 'sculpture' && a.p.group !== b.p.group) continue;
            const dx = a.sx - b.sx;
            const dy = a.sy - b.sy;
            const dist = Math.hypot(dx, dy);
            if (dist < 76) {
              const alpha = (1 - dist / 76) * 0.24;
              ctx.strokeStyle =
                a.p.group === 2
                  ? `rgba(23, 75, 58, ${alpha})`
                  : a.p.group === 1
                    ? `rgba(46, 128, 96, ${alpha})`
                    : `rgba(216, 167, 106, ${alpha * 1.1})`;
              ctx.beginPath();
              ctx.moveTo(a.sx, a.sy);
              ctx.lineTo(b.sx, b.sy);
              ctx.stroke();
            }
          }
        }

        // Depth-sort back to front
        projected.sort((a, b) => b.sz - a.sz);

        for (const item of projected) {
          const depthFactor = Math.max(0.55, Math.min(1.35, 1 - item.sz * 0.35));
          const r = item.p.size * depthFactor;
          ctx.beginPath();
          ctx.arc(item.sx, item.sy, r, 0, Math.PI * 2);
          ctx.fillStyle = item.p.color;
          ctx.globalAlpha = Math.max(0.35, Math.min(0.96, depthFactor * 0.82));
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      if (isVisible) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    startLoop();

    return () => {
      stopLoop();
      window.removeEventListener('resize', resize);
      observer.disconnect();
    };
  }, []);

  const meta = STAGE_META[mode];

  return (
    <div
      ref={containerRef}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative rounded-2xl border border-[#D9E1DA] bg-gradient-to-br from-[#FDFDFC] via-[#F5F2EA] to-[#E3EAE3] shadow-editorial-lg overflow-hidden select-none"
      style={{
        perspective: '1200px',
      }}
    >
      {/* Top interactive mode bar */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-[#D9E1DA]/80 bg-[#FDFDFC]">
        <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.14em] text-[#174B3A]">
          <span className="w-2 h-2 rounded-full bg-[#2E8060] animate-pulse" />
          Interactive 3D Data Stage
        </div>

        <div className="flex items-center gap-1.5" role="tablist" aria-label="3D Data Stage Mode">
          {(['raw', 'mesh', 'sculpture'] as StageMode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                mode === m
                  ? 'bg-[#174B3A] text-white shadow-sm'
                  : 'bg-[#E3EAE3]/80 text-[#35483D] hover:bg-[#D5E1D7]'
              }`}
            >
              {STAGE_META[m].label}
            </button>
          ))}
        </div>
      </div>

      {/* Cursor-responsive 3D tilted viewport */}
      <div
        ref={stageRef}
        className="relative h-[340px] sm:h-[385px] w-full transition-transform duration-200 ease-out will-change-transform"
        style={{
          transform: 'rotateX(0deg) rotateY(0deg)',
          transformStyle: 'preserve-3d',
        }}
      >
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

        {/* Floating Depth Card — Top Left */}
        <div
          className="hidden sm:flex items-center gap-2.5 absolute top-5 left-5 px-3.5 py-2.5 rounded-xl bg-white/95 border border-[#D9E1DA] shadow-editorial"
          style={{ transform: 'translateZ(26px)' }}
        >
          <div className="w-8 h-8 rounded-lg bg-[#174B3A] text-white flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#5B6A62]">
              Active Geometry
            </div>
            <div className="text-xs font-bold text-[#25352D]">{meta.badge}</div>
          </div>
        </div>

        {/* Floating Depth Card — Top Right */}
        <div
          className="hidden sm:flex items-center gap-2.5 absolute top-5 right-5 px-3.5 py-2.5 rounded-xl bg-[#174B3A] text-white shadow-editorial"
          style={{ transform: 'translateZ(34px)' }}
        >
          <TrendingUp className="w-4 h-4 text-[#D8A76A]" />
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#C7D8C5]">
              {meta.metricLabel}
            </div>
            <div className="text-xs font-bold tabular-nums">{meta.metricValue}</div>
          </div>
        </div>

        {/* Floating Bottom Caption Strip */}
        <div
          className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-[#F5F2EA] shadow-editorial border border-white/10"
          style={{ transform: 'translateZ(22px)', backgroundColor: 'rgba(37, 41, 35, 0.96)' }}
        >
          <div className="flex items-center gap-2 text-xs">
            <Sparkles className="w-3.5 h-3.5 text-[#D8A76A] shrink-0" />
            <span className="font-medium">{meta.subtitle}</span>
          </div>
          <span className="text-[10.5px] font-mono text-[#C7D8C5]">
            Move cursor to orbit · Click modes above to morph
          </span>
        </div>
      </div>
    </div>
  );
});
