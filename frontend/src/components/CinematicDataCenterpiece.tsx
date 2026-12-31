import React, { useEffect, useRef } from 'react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';

const SPARK_DATA = [
  { p: 'Q1', v: 32 },
  { p: 'Q2', v: 46 },
  { p: 'Q3', v: 41 },
  { p: 'Q4', v: 64 },
  { p: 'Q5', v: 72 },
  { p: 'Q6', v: 91 },
];

export const CinematicDataCenterpiece: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const width = (canvas.width = 640);
    const height = (canvas.height = 420);

    const nodes = Array.from({ length: 18 }, (_, i) => ({
      x: 50 + (i % 6) * 105 + (i % 2) * 14,
      y: 75 + Math.floor(i / 6) * 125 + ((i * 19) % 28),
      r: 2.2 + (i % 3) * 0.9,
      phase: i * 0.55,
    }));

    const particles = Array.from({ length: 14 }, (_, i) => ({
      progress: i / 14,
      lane: i % 3,
      speed: 0.0022 + (i % 4) * 0.0005,
    }));

    const draw = (t: number) => {
      ctx.clearRect(0, 0, width, height);

      // Subtle architectural grid lines
      ctx.strokeStyle = 'rgba(49, 76, 60, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 40; x < width; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 40; y < height; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Flowing analytical curves: Raw -> AI -> BI
      const lanes = [110, 210, 310];
      lanes.forEach((ly, idx) => {
        ctx.beginPath();
        ctx.moveTo(40, ly);
        ctx.bezierCurveTo(210, ly - 35 + idx * 18, 410, ly + 35 - idx * 16, 600, 145 + idx * 55);
        ctx.strokeStyle = idx === 1 ? 'rgba(49, 76, 60, 0.28)' : 'rgba(166, 180, 155, 0.35)';
        ctx.lineWidth = idx === 1 ? 1.8 : 1.1;
        ctx.stroke();
      });

      // Nodes
      nodes.forEach((n) => {
        const dy = reducedMotion ? 0 : Math.sin(t * 0.0012 + n.phase) * 4;
        ctx.beginPath();
        ctx.arc(n.x, n.y + dy, n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.x > 360 ? 'rgba(216, 167, 106, 0.7)' : 'rgba(49, 76, 60, 0.35)';
        ctx.fill();
      });

      // Moving data particles along lanes
      particles.forEach((p) => {
        if (!reducedMotion) {
          p.progress = (p.progress + p.speed) % 1;
        }
        const u = p.progress;
        const ly = lanes[p.lane];
        const x = 40 + u * 560;
        const y =
          (1 - u) * (1 - u) * ly +
          2 * (1 - u) * u * (ly + (p.lane === 1 ? -18 : 16)) +
          u * u * (145 + p.lane * 55);
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = p.lane === 1 ? '#314C3C' : '#D8A76A';
        ctx.fill();
      });

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw(0);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="relative w-full rounded-2xl border border-[#D9DBD2] bg-[#F5F2EA] p-4 sm:p-6 shadow-editorial-lg overflow-hidden">
      {/* Live Canvas Data Stream Backdrop */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-85"
      />

      {/* Top Stage Header */}
      <div className="relative z-10 flex items-center justify-between gap-2 pb-4 border-b border-[#D9DBD2]/80">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#314C3C]">
          <span className="w-2 h-2 rounded-full bg-[#314C3C]" />
          Raw Data → AI Analysis → Business Intelligence
        </div>
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#252923] text-[#F5F2EA] tracking-wide">
          Demo Preview
        </span>
      </div>

      {/* Layered 3-Plane Architectural Composition */}
      <div className="relative z-10 mt-5 grid grid-cols-12 gap-3 sm:gap-4 items-stretch">
        {/* Plane 1: Raw Input Grid */}
        <div className="col-span-12 sm:col-span-4 rounded-xl border border-[#D9DBD2] bg-[#EDEBE3]/95 p-3.5 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#65736B]">
              01 / Raw Stream
            </div>
            <div className="space-y-1.5 font-mono text-[10.5px] text-[#242B25]">
              <div className="flex justify-between px-2 py-1 rounded bg-[#F5F2EA] border border-[#D9DBD2]">
                <span>order_date</span>
                <span className="text-[#C58B35]">3 nulls</span>
              </div>
              <div className="flex justify-between px-2 py-1 rounded bg-[#F5F2EA] border border-[#D9DBD2]">
                <span>revenue_inr</span>
                <span className="text-[#314C3C]">numeric</span>
              </div>
              <div className="flex justify-between px-2 py-1 rounded bg-[#F5F2EA] border border-[#D9DBD2]">
                <span>region</span>
                <span className="text-[#C65C55]">2 dupes</span>
              </div>
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-[#D9DBD2] text-[10px] text-[#65736B]">
            CSV · XLSX · XLS · JSON · SQLite
          </div>
        </div>

        {/* Plane 2: Charcoal Analytical Core */}
        <div className="col-span-12 sm:col-span-4 rounded-xl bg-[#252923] text-[#F5F2EA] p-4 flex flex-col justify-between shadow-editorial">
          <div className="space-y-2">
            <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D8A76A]">
              02 / AI Engine
            </div>
            <div className="font-serifDisplay text-lg leading-snug text-[#F5F2EA]">
              Deterministic Python + Autonomous Agents
            </div>
            <div className="space-y-1 pt-1">
              {['Impute & Deduplicate', 'Pearson / ANOVA / Forecast', 'Domain Chart Selection'].map((step) => (
                <div key={step} className="flex items-center gap-1.5 text-[11px] text-[#C7D8C5]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D8A76A]" />
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between text-[10px] text-[#A6B49B]">
            <span>Audit Score</span>
            <span className="font-mono font-bold text-[#F5F2EA]">96.4 / 100</span>
          </div>
        </div>

        {/* Plane 3: Elevated Executive Intelligence Card */}
        <div className="col-span-12 sm:col-span-4 rounded-xl border border-[#C7D8C5] bg-[#FDFDFC] p-3.5 flex flex-col justify-between shadow-editorial">
          <div>
            <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#314C3C]">
              03 / Intelligence
            </div>
            <div className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#242B25] tabular-nums">
              +18.4%
            </div>
            <div className="text-[11px] text-[#314C3C] font-medium">Quarterly Signal Lift</div>
          </div>

          <div className="h-20 w-full mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={SPARK_DATA}>
                <defs>
                  <linearGradient id="cineSpark" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#314C3C" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#314C3C" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="v" stroke="#314C3C" strokeWidth={2} fill="url(#cineSpark)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="text-[10px] text-[#65736B] flex justify-between">
            <span>Ready Dash</span>
            <span>PDF & Excel</span>
          </div>
        </div>
      </div>
    </div>
  );
};
