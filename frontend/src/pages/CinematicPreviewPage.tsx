import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  MessageSquareText,
  Sparkles,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CinematicDataCenterpiece } from '../components/CinematicDataCenterpiece';
import { CHART_PALETTE, EDITORIAL_CHART_THEME } from '../lib/theme';

gsap.registerPlugin(ScrollTrigger);

interface CinematicPreviewPageProps {
  onBackToOriginal: () => void;
  onSignIn: () => void;
  onExplorePlatform: () => void;
  onTryAiAnalyst: () => void;
  onOpenDashboardStudio: () => void;
}

const SEVEN_AGENTS = [
  { num: '01', name: 'Data Understanding', detail: 'Profiles column schemas, semantic types, primary keys, date fields, and industry domain automatically.' },
  { num: '02', name: 'Data Cleaning', detail: 'Detects missing values, removes exact duplicates, flags IQR outliers, and preserves raw uploads.' },
  { num: '03', name: 'Data Transformation', detail: 'Standardizes inconsistent dates, trims categories, and engineers clean analytical features.' },
  { num: '04', name: 'Exploratory Data Analysis', detail: 'Computes descriptive distributions, quartiles, category shares, and longitudinal trends.' },
  { num: '05', name: 'Statistical Analysis', detail: 'Runs Pearson/Spearman correlations, ANOVA, t-tests, chi-square, and practical effect sizes.' },
  { num: '06', name: 'Visualization', detail: 'Selects domain-appropriate charts, KPIs, slicers, and cross-filtering dimensions.' },
  { num: '07', name: 'Insight Reporting', detail: 'Synthesizes executive findings, recommendations, and validated PDF/Excel business reports.' },
];

type PreviewDomain = 'ecommerce' | 'hr' | 'railway' | 'healthcare' | 'sports';

const RESULT_DOMAINS: Record<
  PreviewDomain,
  {
    label: string;
    kpis: { label: string; value: string; delta: string }[];
    data: { name: string; current: number; prior: number }[];
  }
> = {
  ecommerce: {
    label: 'E-Commerce',
    kpis: [
      { label: 'Gross Sales', value: '₹2.18M', delta: '+14.2%' },
      { label: 'Repeat Rate', value: '30.2%', delta: '+3.4 pts' },
      { label: 'Avg Order Value', value: '₹1,840', delta: '+5.1%' },
      { label: 'Quality Score', value: '96.4/100', delta: 'Audited' },
    ],
    data: [
      { name: 'Skincare', current: 620, prior: 490 },
      { name: 'Electronics', current: 540, prior: 460 },
      { name: 'Apparel', current: 430, prior: 375 },
      { name: 'Home', current: 350, prior: 310 },
      { name: 'Wellness', current: 240, prior: 205 },
    ],
  },
  hr: {
    label: 'HR Analytics',
    kpis: [
      { label: 'Headcount', value: '1,240', delta: '+4.8%' },
      { label: 'Attrition Rate', value: '6.5%', delta: '-0.9 pts' },
      { label: 'Satisfaction', value: '4.2 / 5', delta: '+0.3' },
      { label: 'Roles Filled', value: '92%', delta: 'On target' },
    ],
    data: [
      { name: 'Engineering', current: 320, prior: 304 },
      { name: 'Operations', current: 280, prior: 261 },
      { name: 'Sales', current: 250, prior: 229 },
      { name: 'Finance', current: 230, prior: 221 },
      { name: 'HR', current: 160, prior: 152 },
    ],
  },
  railway: {
    label: 'Railway',
    kpis: [
      { label: 'Bookings', value: '20,480', delta: '+10.3%' },
      { label: 'Revenue', value: '₹5.3Cr', delta: '+10.7%' },
      { label: 'Occupancy', value: '79.9%', delta: '+2.1 pts' },
      { label: 'On-Time Rate', value: '91.4%', delta: '+1.4 pts' },
    ],
    data: [
      { name: 'DEL-MUM', current: 4400, prior: 3980 },
      { name: 'MUM-PUN', current: 3820, prior: 3510 },
      { name: 'LKO-DEL', current: 2940, prior: 2620 },
      { name: 'HWH-PRI', current: 2410, prior: 2150 },
      { name: 'HYD-BLR', current: 2180, prior: 1990 },
    ],
  },
  healthcare: {
    label: 'Healthcare',
    kpis: [
      { label: 'Admissions', value: '3,420', delta: '+3.1%' },
      { label: 'Bed Utilization', value: '84.6%', delta: 'Optimal' },
      { label: 'Avg Wait', value: '18 min', delta: '-4 min' },
      { label: 'Discharge Rate', value: '96.2%', delta: '+0.8 pts' },
    ],
    data: [
      { name: 'Cardiology', current: 810, prior: 760 },
      { name: 'Orthopedics', current: 690, prior: 640 },
      { name: 'Pediatrics', current: 620, prior: 590 },
      { name: 'Neurology', current: 540, prior: 510 },
      { name: 'General', current: 760, prior: 730 },
    ],
  },
  sports: {
    label: 'Cricket & Sports',
    kpis: [
      { label: 'Total Runs', value: '14,820', delta: '74 matches' },
      { label: 'Strike Rate', value: '142.6', delta: '+6.4' },
      { label: 'Wickets', value: '892', delta: '12.1 / match' },
      { label: 'Boundary %', value: '61.4%', delta: '+2.3 pts' },
    ],
    data: [
      { name: 'Powerplay', current: 4210, prior: 3920 },
      { name: 'Middle Overs', current: 5890, prior: 5410 },
      { name: 'Death Overs', current: 4720, prior: 4180 },
    ],
  },
};

const AI_PROMPTS = [
  {
    id: 'rev',
    q: 'What is driving monthly revenue growth?',
    answer:
      'Laptop (₹13.2M, 37.3% share) and Smartphone (₹8.9M) account for 62.4% of total revenue. Units sold correlate strongly with profit (r = 0.93, p < 0.001).',
    chart: [
      { name: 'Laptop', val: 13.2 },
      { name: 'Phone', val: 8.9 },
      { name: 'Monitor', val: 6.4 },
      { name: 'Tablet', val: 4.1 },
    ],
  },
  {
    id: 'anom',
    q: 'Identify unusual records and quality risks.',
    answer:
      'Detected 63 exact duplicate rows (removed) and 14 IQR revenue outliers (retained & flagged). Zero unattributed deletions; original upload preserved intact.',
    chart: [
      { name: 'Valid', val: 94.2 },
      { name: 'Imputed', val: 3.1 },
      { name: 'Flagged', val: 1.9 },
      { name: 'Dupes', val: 0.8 },
    ],
  },
  {
    id: 'exec',
    q: 'Create a 3-point executive brief.',
    answer:
      '1) Expand Laptop & Monitor bundles in North/West regions. 2) Standardize channel casing ("online" → "Online"). 3) Automate weekly quality alerts above 90/100.',
    chart: [
      { name: 'North', val: 42 },
      { name: 'West', val: 31 },
      { name: 'South', val: 18 },
      { name: 'East', val: 9 },
    ],
  },
];

const STUDIO_DATA = [
  { month: 'Jan', rev: 420, prof: 118 },
  { month: 'Feb', rev: 465, prof: 132 },
  { month: 'Mar', rev: 518, prof: 149 },
  { month: 'Apr', rev: 492, prof: 138 },
  { month: 'May', rev: 584, prof: 171 },
  { month: 'Jun', rev: 642, prof: 194 },
];

export const CinematicPreviewPage: React.FC<CinematicPreviewPageProps> = ({
  onBackToOriginal,
  onSignIn,
  onExplorePlatform,
  onTryAiAnalyst,
  onOpenDashboardStudio,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [transformView, setTransformView] = useState<'raw' | 'clean'>('clean');
  const [activeAgentIdx, setActiveAgentIdx] = useState(0);
  const [activeDomain, setActiveDomain] = useState<PreviewDomain>('ecommerce');
  const [activePromptIdx, setActivePromptIdx] = useState(0);
  const [studioChart, setStudioChart] = useState<'bar' | 'area'>('area');
  const [studioMetric, setStudioMetric] = useState<'rev' | 'prof'>('rev');

  const ct = EDITORIAL_CHART_THEME;
  const domainData = RESULT_DOMAINS[activeDomain];
  const promptData = AI_PROMPTS[activePromptIdx];

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !rootRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from('.cp-hero-stagger', {
        y: 28,
        opacity: 0,
        duration: 0.85,
        stagger: 0.09,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      gsap.utils.toArray<HTMLElement>('.cp-reveal').forEach((el) => {
        gsap.from(el, {
          y: 36,
          opacity: 0,
          duration: 0.8,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 85%',
            once: true,
          },
        });
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={rootRef} className="min-h-screen bg-[#F5F2EA] text-[#25352D] overflow-x-hidden">
      {/* Safe Preview Banner + Minimal Editorial Nav */}
      <header className="sticky top-0 z-30 border-b border-[#D9E1DA] bg-[#F5F2EA]/94 backdrop-blur-md">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg overflow-hidden bg-white border border-[#D9E1DA] p-0.5 shadow-sm shrink-0">
              <img src="/logo.jpg" alt="Ready Analyst AI" className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[#25352D] leading-tight truncate">
                Ready Analyst <span className="text-[#174B3A]">AI</span>
              </div>
              <div className="text-[10.5px] font-medium text-[#5B6A62] truncate">
                Cinematic Preview · /preview/cinematic
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToOriginal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#25352D] hover:bg-[#E3EAE3] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Current Homepage</span>
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#35483D] hover:text-[#174B3A] whitespace-nowrap"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onExplorePlatform}
              className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              Explore Platform
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* ====================================================================
          CINEMATIC HERO (#F5F2EA -> #EDEBE9)
         ==================================================================== */}
      <section className="relative min-h-[calc(100vh-4rem)] flex flex-col justify-center bg-gradient-to-b from-[#F5F2EA] to-[#EDEBE9] overflow-hidden">
        <div
          aria-hidden="true"
          className="cine-watermark pointer-events-none select-none absolute top-2 left-1/2 -translate-x-1/2 w-full text-center text-[#174B3A]/[0.045] whitespace-nowrap"
        >
          READY ANALYST AI
        </div>

        <div className="relative z-10 max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-5 space-y-6">
              <div className="cp-hero-stagger inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#C7D8C5]/60 border border-[#A6B49B]/60 text-[#174B3A] text-[11px] font-semibold uppercase tracking-[0.14em]">
                <img src="/logo.jpg" alt="" className="w-4 h-4 rounded-sm object-contain bg-white" />
                Modern Editorial Intelligence
              </div>

              <h1 className="cp-hero-stagger cine-hero-display text-[#25352D]">
                FROM RAW DATA
                <br />
                <span className="italic text-[#174B3A]">TO REAL INTELLIGENCE.</span>
              </h1>

              <p className="cp-hero-stagger text-[15.5px] leading-[1.68] text-[#48574E] max-w-md">
                Transform complex datasets into meaningful insights, interactive dashboards and better business
                decisions.
              </p>

              <div className="cp-hero-stagger flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onExplorePlatform}
                  className="btn-forest px-6 py-3.5 text-sm inline-flex items-center gap-2 shadow-editorial"
                >
                  Explore Platform
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#cp-problem"
                  className="px-5 py-3.5 rounded-lg border border-[#C8D4CA] bg-white hover:border-[#174B3A] text-sm font-semibold text-[#25352D] inline-flex items-center gap-2 transition-colors"
                >
                  See How It Works
                  <ArrowDown className="w-4 h-4 text-[#174B3A]" />
                </a>
              </div>
            </div>

            <div className="cp-hero-stagger lg:col-span-7">
              <CinematicDataCenterpiece />
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 01 — THE PROBLEM (#EDEBE9)
         ==================================================================== */}
      <section id="cp-problem" className="border-t border-[#D9E1DA] bg-[#EDEBE9] py-24 lg:py-32">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 grid lg:grid-cols-12 gap-12 items-center">
          <div className="cp-reveal lg:col-span-6 space-y-4">
            <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#174B3A]">
              01 — The Problem
            </div>
            <h2 className="cine-section-display text-[#25352D]">
              Your data is full
              <br />
              <span className="italic text-[#174B3A]">of answers.</span>
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#48574E] max-w-lg">
              They are just buried behind missing cells, duplicate exports, inconsistent dates, and disconnected tools.
              Ready Analyst AI turns raw files into audited intelligence automatically.
            </p>
          </div>

          <div className="cp-reveal lg:col-span-6 grid grid-cols-2 gap-4">
            {[
              { tag: 'RAW NULLS', val: '1,420 cells', note: 'Tracked & imputed transparently', tint: 'bg-[#F5F2EA]' },
              { tag: 'DUPLICATES', val: 'Exact match', note: 'Reconciled without silent drops', tint: 'bg-[#C7D8C5]/50' },
              { tag: 'OUTLIERS', val: 'IQR Audit', note: 'Flagged safely, never hidden', tint: 'bg-[#D8A76A]/20' },
              { tag: 'ZERO COST', val: 'Python Core', note: 'Deterministic math, no paid lock-in', tint: 'bg-white' },
            ].map((item) => (
              <div key={item.tag} className={`p-5 rounded-2xl border border-[#D9E1DA] ${item.tint} space-y-2`}>
                <div className="text-[10px] font-mono font-bold tracking-widest text-[#174B3A]">{item.tag}</div>
                <div className="font-display text-2xl font-bold text-[#25352D]">{item.val}</div>
                <p className="text-xs text-[#48574E]">{item.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 02 — THE TRANSFORMATION (#252923 Charcoal)
         ==================================================================== */}
      <section className="bg-[#252923] text-[#F5F2EA] py-24 lg:py-32">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="cp-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D8A76A]">
                02 — The Transformation
              </div>
              <h2 className="cine-section-display text-[#F5F2EA]">
                Turn complexity
                <br />
                <span className="italic text-[#C7D8C5]">into clarity.</span>
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTransformView('raw')}
                className={`ra-pill-dark px-4 py-2 text-xs ${transformView === 'raw' ? 'ra-pill-dark-selected' : ''}`}
              >
                Before · Raw Messy Data
              </button>
              <button
                type="button"
                onClick={() => setTransformView('clean')}
                className={`ra-pill-dark px-4 py-2 text-xs ${transformView === 'clean' ? 'ra-pill-dark-selected' : ''}`}
              >
                After · Audited & Clean
              </button>
            </div>
          </div>

          <div className="cp-reveal rounded-2xl bg-[#F5F2EA] text-[#25352D] p-6 sm:p-8 shadow-editorial-lg">
            <div className="flex items-center justify-between pb-4 border-b border-[#D9E1DA] mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-[#174B3A]">
                {transformView === 'raw'
                  ? 'Raw Uploaded CSV (Illustrative Preview — 3 Quality Issues)'
                  : 'Cleaned & Reconciled Output (Original File Preserved)'}
              </span>
              <span className="text-xs font-semibold text-[#48574E]">
                {transformView === 'raw' ? 'Quality: 71.4/100' : 'Quality: 96.4/100'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left font-mono border-collapse">
                <thead>
                  <tr className="border-b border-[#D9E1DA] text-[#5B6A62]">
                    <th className="py-2 pr-4">order_date</th>
                    <th className="py-2 pr-4">channel</th>
                    <th className="py-2 pr-4">revenue</th>
                    <th className="py-2">audit_status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9E1DA]/70">
                  {transformView === 'raw' ? (
                    <>
                      <tr>
                        <td className="py-2.5 pr-4">2025/01/10</td>
                        <td className="py-2.5 pr-4 bg-[#D8A76A]/25">online </td>
                        <td className="py-2.5 pr-4">120,000</td>
                        <td className="py-2.5 text-[#8C5E1A]">inconsistent casing</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4">2025-01-10</td>
                        <td className="py-2.5 pr-4">Online</td>
                        <td className="py-2.5 pr-4 bg-[#C65C55]/15 text-[#8C2F2A]">NULL</td>
                        <td className="py-2.5 text-[#8C2F2A]">missing numeric</td>
                      </tr>
                      <tr className="bg-[#C65C55]/10">
                        <td className="py-2.5 pr-4">2025-02-05</td>
                        <td className="py-2.5 pr-4">Retail</td>
                        <td className="py-2.5 pr-4">88,000</td>
                        <td className="py-2.5 text-[#8C2F2A]">duplicate row</td>
                      </tr>
                    </>
                  ) : (
                    <>
                      <tr>
                        <td className="py-2.5 pr-4">2025-01-10</td>
                        <td className="py-2.5 pr-4 font-semibold text-[#174B3A]">Online</td>
                        <td className="py-2.5 pr-4">120,000.00</td>
                        <td className="py-2.5 text-[#26845A]">standardized</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4">2025-01-10</td>
                        <td className="py-2.5 pr-4">Online</td>
                        <td className="py-2.5 pr-4 font-semibold text-[#174B3A]">104,000.00</td>
                        <td className="py-2.5 text-[#26845A]">median imputed</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4">2025-02-05</td>
                        <td className="py-2.5 pr-4">Retail</td>
                        <td className="py-2.5 pr-4">88,000.00</td>
                        <td className="py-2.5 text-[#26845A]">deduplicated & verified</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 03 — THE AI ENGINE (#F5F2EA Warm Ivory)
         ==================================================================== */}
      <section className="bg-[#F5F2EA] py-24 lg:py-32 border-b border-[#D9E1DA]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-12">
          <div className="cp-reveal max-w-2xl space-y-3">
            <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#174B3A]">
              03 — The AI Engine
            </div>
            <h2 className="cine-section-display text-[#25352D]">
              Seven agents.
              <br />
              <span className="italic text-[#174B3A]">One intelligent workflow.</span>
            </h2>
          </div>

          <div className="cp-reveal grid lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-3">
              {SEVEN_AGENTS.map((a, idx) => {
                const active = activeAgentIdx === idx;
                return (
                  <button
                    key={a.num}
                    type="button"
                    onClick={() => setActiveAgentIdx(idx)}
                    className={`text-left p-4 rounded-xl border transition-all ${
                      active
                        ? 'bg-[#174B3A] border-[#174B3A] text-white shadow-editorial'
                        : 'bg-white border-[#D9E1DA] text-[#25352D] hover:border-[#2E8060]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`font-serifDisplay text-2xl ${active ? 'text-[#D8A76A]' : 'text-[#174B3A]'}`}>
                        {a.num}
                      </span>
                      <CheckCircle2 className={`w-4 h-4 ${active ? 'text-[#C7D8C5]' : 'text-[#4D8B72]'}`} />
                    </div>
                    <div className="mt-1.5 font-display text-sm font-semibold">{a.name}</div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-[#174B3A] text-white p-8 space-y-4 shadow-editorial-lg">
              <div className="font-serifDisplay text-5xl text-[#D8A76A]">{SEVEN_AGENTS[activeAgentIdx].num}</div>
              <h3 className="font-serifDisplay text-3xl text-white">{SEVEN_AGENTS[activeAgentIdx].name}</h3>
              <p className="text-sm leading-relaxed text-[#E3EAE3]">{SEVEN_AGENTS[activeAgentIdx].detail}</p>
              <div className="pt-4 border-t border-white/15 flex items-center justify-between text-xs text-[#C7D8C5]">
                <span>Consolidated into 4 fast LangGraph nodes</span>
                <button
                  type="button"
                  onClick={onExplorePlatform}
                  className="font-semibold text-[#D8A76A] hover:underline inline-flex items-center gap-1"
                >
                  Run Pipeline <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 04 — THE RESULT (#174B3A Forest Green)
         ==================================================================== */}
      <section className="bg-[#174B3A] text-[#F5F2EA] py-24 lg:py-32">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="cp-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D8A76A]">
                04 — The Result
              </div>
              <h2 className="cine-section-display text-white">
                Insights you can
                <br />
                <span className="italic text-[#C7D8C5]">act on.</span>
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              {(Object.keys(RESULT_DOMAINS) as PreviewDomain[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setActiveDomain(d)}
                  className={`ra-pill-dark px-3.5 py-2 text-xs ${activeDomain === d ? 'ra-pill-dark-selected' : ''}`}
                >
                  {RESULT_DOMAINS[d].label}
                </button>
              ))}
            </div>
          </div>

          <div className="cp-reveal rounded-2xl bg-[#F5F2EA] text-[#25352D] p-6 sm:p-8 shadow-editorial-lg space-y-6">
            <div className="flex items-center justify-between border-b border-[#D9E1DA] pb-3">
              <span className="font-display text-lg font-bold">{domainData.label} Executive View</span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#D8A76A]/25 text-[#7A5218]">
                Demonstration Data
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {domainData.kpis.map((k) => (
                <div key={k.label} className="p-4 rounded-xl bg-white border border-[#D9E1DA]">
                  <div className="ra-meta">{k.label}</div>
                  <div className="font-display text-2xl font-bold text-[#25352D] mt-1 tabular-nums">{k.value}</div>
                  <div className="text-xs font-medium text-[#2E8060] mt-0.5">{k.delta}</div>
                </div>
              ))}
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer key={activeDomain} width="100%" height="100%">
                <BarChart data={domainData.data}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: ct.tick }} />
                  <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                  <Tooltip />
                  <Bar dataKey="current" name="Current" fill={CHART_PALETTE[0]} radius={[5, 5, 0, 0]} />
                  <Bar dataKey="prior" name="Prior" fill={CHART_PALETTE[2]} radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 05 — AI ANALYST (#EDEBE9)
         ==================================================================== */}
      <section className="bg-[#EDEBE9] py-24 lg:py-32 border-b border-[#D9E1DA]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 grid lg:grid-cols-12 gap-12 items-center">
          <div className="cp-reveal lg:col-span-5 space-y-5">
            <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#174B3A]">
              05 — AI Analyst
            </div>
            <h2 className="cine-section-display text-[#25352D]">
              Ask your data
              <br />
              <span className="italic text-[#174B3A]">anything.</span>
            </h2>
            <div className="space-y-2">
              {AI_PROMPTS.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePromptIdx(idx)}
                  className={`w-full text-left px-4 py-3 rounded-xl border text-xs font-semibold transition-all ${
                    activePromptIdx === idx
                      ? 'bg-[#174B3A] border-[#174B3A] text-white'
                      : 'bg-white border-[#D9E1DA] text-[#25352D] hover:bg-[#E3EAE3]'
                  }`}
                >
                  {p.q}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onTryAiAnalyst}
              className="btn-forest px-5 py-3 text-xs inline-flex items-center gap-2"
            >
              <MessageSquareText className="w-4 h-4" />
              Open AI Analyst Workspace
            </button>
          </div>

          <div className="cp-reveal lg:col-span-7 rounded-2xl bg-white border border-[#D9E1DA] p-6 shadow-editorial-lg space-y-4">
            <div className="flex items-center justify-between text-xs text-[#174B3A] font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> Grounded Response (Demonstration Data)
              </span>
              <span className="font-mono text-[#5B6A62]">Deterministic Python</span>
            </div>
            <p className="text-sm leading-relaxed text-[#25352D] bg-[#DCE8DF]/65 border border-[#C4D6C9] p-4 rounded-xl">
              {promptData.answer}
            </p>
            <div className="h-48 w-full">
              <ResponsiveContainer key={promptData.id} width="100%" height="100%">
                <BarChart data={promptData.chart}>
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: ct.tick }} />
                  <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                  <Tooltip />
                  <Bar dataKey="val" fill="#174B3A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 06 — DASHBOARD STUDIO (#252923 Charcoal)
         ==================================================================== */}
      <section className="bg-[#252923] text-[#F5F2EA] py-24 lg:py-32">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="cp-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D8A76A]">
                06 — Dashboard Studio
              </div>
              <h2 className="cine-section-display text-white">
                Build the view
                <br />
                <span className="italic text-[#C7D8C5]">that matters.</span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['bar', 'area'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setStudioChart(t)}
                  className={`ra-pill-dark px-3.5 py-1.5 text-xs capitalize ${studioChart === t ? 'ra-pill-dark-selected' : ''}`}
                >
                  {t} Chart
                </button>
              ))}
              {(['rev', 'prof'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setStudioMetric(m)}
                  className={`ra-pill-dark px-3.5 py-1.5 text-xs ${studioMetric === m ? 'ra-pill-dark-selected' : ''}`}
                >
                  {m === 'rev' ? 'Revenue' : 'Profit'}
                </button>
              ))}
            </div>
          </div>

          <div className="cp-reveal rounded-2xl bg-[#F5F2EA] text-[#25352D] p-6 sm:p-8 shadow-editorial-lg space-y-5">
            <div className="flex items-center justify-between border-b border-[#D9E1DA] pb-4">
              <div className="flex items-center gap-2 font-display text-sm font-bold">
                <BarChart3 className="w-4 h-4 text-[#174B3A]" />
                Ready Dash Preview · {studioMetric === 'rev' ? 'Revenue ($K)' : 'Profit ($K)'}
              </div>
              <button
                type="button"
                onClick={onOpenDashboardStudio}
                className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                Launch Dashboard Studio <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer key={`${studioChart}-${studioMetric}`} width="100%" height="100%">
                {studioChart === 'bar' ? (
                  <BarChart data={STUDIO_DATA}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
                    <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                    <Tooltip />
                    <Bar dataKey={studioMetric} fill={studioMetric === 'rev' ? '#174B3A' : '#D8A76A'} radius={[5, 5, 0, 0]} />
                  </BarChart>
                ) : (
                  <AreaChart data={STUDIO_DATA} margin={{ top: 10, right: 18, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
                    <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey={studioMetric}
                      stroke={studioMetric === 'rev' ? '#174B3A' : '#C58B35'}
                      strokeWidth={2.4}
                      fill={studioMetric === 'rev' ? '#C7D8C5' : '#D8A76A'}
                      fillOpacity={0.45}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 07 — FINAL BRAND REVEAL (#174B3A Deep Forest Green)
         ==================================================================== */}
      <footer className="bg-[#174B3A] text-white py-24">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="cp-reveal space-y-6">
            <div className="w-14 h-14 rounded-2xl bg-white p-1.5 shadow-editorial">
              <img src="/logo.jpg" alt="Ready Analyst AI logo" className="w-full h-full object-contain" />
            </div>
            <div className="font-serifDisplay text-[clamp(3.4rem,9.5vw,8.5rem)] leading-[0.92] tracking-[-0.03em] text-white">
              READY ANALYST AI
            </div>
            <p className="text-base sm:text-lg text-[#C7D8C5] font-medium">
              From Raw Data to Real Intelligence.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onExplorePlatform}
                className="px-6 py-3.5 rounded-lg bg-[#F5F2EA] text-[#174B3A] hover:bg-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                Explore Platform <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onBackToOriginal}
                className="px-6 py-3.5 rounded-lg border border-white/30 text-white hover:bg-white/10 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Current Homepage
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
