import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowDown,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  MessageSquareText,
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
import { BrandMark } from '../components/BrandMark';
import { CinematicDataCenterpiece } from '../components/CinematicDataCenterpiece';
import { CHART_PALETTE, EDITORIAL_CHART_THEME } from '../lib/theme';

gsap.registerPlugin(ScrollTrigger);

interface LandingPageProps {
  onSignIn: () => void;
  onGetStarted: () => void;
  onExploreDemo: () => void;
  onTryAiAnalyst?: () => void;
  onRunDataset?: () => void;
  onOpenBuilder?: () => void;
}

const SEVEN_STAGES = [
  { num: '01', name: 'Data Understanding', group: 'Agent 1 · Data Prep', desc: 'Profiles schema, semantic types, identifiers, date formats, and industry domain automatically.' },
  { num: '02', name: 'Data Cleaning', group: 'Agent 1 · Data Prep', desc: 'Detects nulls, deduplicates exact records, flags outliers, and logs every reconciliation step.' },
  { num: '03', name: 'Data Transformation', group: 'Agent 2 · Transform & EDA', desc: 'Standardizes dates, extracts time hierarchies, and engineers analytical features cleanly.' },
  { num: '04', name: 'Exploratory Analysis', group: 'Agent 2 · Transform & EDA', desc: 'Computes distributions, quartiles, category shares, and longitudinal trends in Python.' },
  { num: '05', name: 'Statistical Analysis', group: 'Agent 3 · Stats & Visuals', desc: 'Runs Pearson/Spearman, ANOVA, t-tests, chi-square, and reports practical effect sizes.' },
  { num: '06', name: 'Visualization Engine', group: 'Agent 3 · Stats & Visuals', desc: 'Selects domain-appropriate charts, KPI cards, slicers, and cross-filter dimensions.' },
  { num: '07', name: 'Insight Reporting', group: 'Agent 4 · Insights & Export', desc: 'Synthesizes grounded executive narratives, actions, and validated PDF/Excel briefs.' },
];

type DemoDomain = 'ecommerce' | 'hr' | 'railway' | 'healthcare' | 'entertainment' | 'sports';

const DEMO_DASHBOARDS: Record<
  DemoDomain,
  {
    label: string;
    subtitle: string;
    kpis: { label: string; value: string; note: string }[];
    seriesLabel: string;
    data: { name: string; primary: number; secondary: number }[];
  }
> = {
  ecommerce: {
    label: 'E-Commerce',
    subtitle: 'Illustrative demonstration dataset — Gross sales, repeat orders & channel CAC',
    kpis: [
      { label: 'Gross Sales', value: '₹2.18M', note: '+14.2% vs prior' },
      { label: 'Repeat Rate', value: '30.2%', note: '+3.4 pts' },
      { label: 'Avg Order Value', value: '₹1,840', note: '+5.1%' },
      { label: 'Blended CAC', value: '₹298', note: '-8.2% cost' },
    ],
    seriesLabel: 'Category Revenue vs Prior Period (₹K)',
    data: [
      { name: 'Skincare', primary: 620, secondary: 490 },
      { name: 'Electronics', primary: 540, secondary: 460 },
      { name: 'Apparel', primary: 430, secondary: 375 },
      { name: 'Home', primary: 350, secondary: 310 },
      { name: 'Wellness', primary: 240, secondary: 205 },
    ],
  },
  hr: {
    label: 'HR Analytics',
    subtitle: 'Illustrative demonstration dataset — Headcount, retention & satisfaction',
    kpis: [
      { label: 'Total Employees', value: '1,240', note: '+4.8% YoY' },
      { label: 'Attrition Rate', value: '6.5%', note: '-0.9 pts' },
      { label: 'Satisfaction', value: '4.2 / 5', note: '+0.3 pts' },
      { label: 'Roles Filled', value: '92%', note: 'On target' },
    ],
    seriesLabel: 'Active Headcount vs Retained by Department',
    data: [
      { name: 'Engineering', primary: 320, secondary: 304 },
      { name: 'Operations', primary: 280, secondary: 261 },
      { name: 'Sales', primary: 250, secondary: 229 },
      { name: 'Finance', primary: 230, secondary: 221 },
      { name: 'HR', primary: 160, secondary: 152 },
    ],
  },
  railway: {
    label: 'Railway',
    subtitle: 'Illustrative demonstration dataset — Corridor bookings, revenue & occupancy',
    kpis: [
      { label: 'Total Bookings', value: '20,480', note: '+10.3%' },
      { label: 'Route Revenue', value: '₹5.3Cr', note: '+10.7%' },
      { label: 'Occupancy', value: '79.9%', note: '+2.1 pts' },
      { label: 'On-Time Rate', value: '91.4%', note: '+1.4 pts' },
    ],
    seriesLabel: 'Bookings by Major Corridor',
    data: [
      { name: 'DEL-MUM', primary: 4400, secondary: 3980 },
      { name: 'MUM-PUN', primary: 3820, secondary: 3510 },
      { name: 'LKO-DEL', primary: 2940, secondary: 2620 },
      { name: 'HWH-PRI', primary: 2410, secondary: 2150 },
      { name: 'HYD-BLR', primary: 2180, secondary: 1990 },
    ],
  },
  healthcare: {
    label: 'Healthcare',
    subtitle: 'Illustrative demonstration dataset — Admissions, bed utilization & wait time',
    kpis: [
      { label: 'Admissions', value: '3,420', note: '+3.1%' },
      { label: 'Bed Utilization', value: '84.6%', note: 'Optimal band' },
      { label: 'Avg Wait Time', value: '18 min', note: '-4 min' },
      { label: 'Discharge Rate', value: '96.2%', note: '+0.8 pts' },
    ],
    seriesLabel: 'Patient Volume by Clinical Department',
    data: [
      { name: 'Cardiology', primary: 810, secondary: 760 },
      { name: 'Orthopedics', primary: 690, secondary: 640 },
      { name: 'Pediatrics', primary: 620, secondary: 590 },
      { name: 'Neurology', primary: 540, secondary: 510 },
      { name: 'General', primary: 760, secondary: 730 },
    ],
  },
  entertainment: {
    label: 'Entertainment',
    subtitle: 'Illustrative demonstration dataset — Catalog additions & viewer scores',
    kpis: [
      { label: 'Catalog Titles', value: '8,807', note: '+620 added' },
      { label: 'Movies Share', value: '69.6%', note: '6,131 titles' },
      { label: 'Series Share', value: '30.4%', note: '2,676 titles' },
      { label: 'Avg Score', value: '7.4 / 10', note: '+0.2 pts' },
    ],
    seriesLabel: 'Catalog Additions by Genre',
    data: [
      { name: 'Drama', primary: 2420, secondary: 1980 },
      { name: 'Comedy', primary: 1670, secondary: 1410 },
      { name: 'Action', primary: 1290, secondary: 1120 },
      { name: 'Documentary', primary: 980, secondary: 840 },
      { name: 'Sci-Fi', primary: 740, secondary: 650 },
    ],
  },
  sports: {
    label: 'Cricket & Sports',
    subtitle: 'Illustrative demonstration dataset — Match phase scoring & strike rate',
    kpis: [
      { label: 'Total Runs', value: '14,820', note: '74 matches' },
      { label: 'Strike Rate', value: '142.6', note: '+6.4' },
      { label: 'Wickets', value: '892', note: '12.1 / match' },
      { label: 'Boundary %', value: '61.4%', note: '+2.3 pts' },
    ],
    seriesLabel: 'Runs Scored by Match Phase',
    data: [
      { name: 'Powerplay', primary: 4210, secondary: 3920 },
      { name: 'Middle Overs', primary: 5890, secondary: 5410 },
      { name: 'Death Overs', primary: 4720, secondary: 4180 },
    ],
  },
};

const AI_DEMO_CHART = [
  { name: 'Laptop', value: 13.2 },
  { name: 'Smartphone', value: 8.9 },
  { name: 'Monitor', value: 6.4 },
  { name: 'Tablet', value: 4.1 },
  { name: 'Audio', value: 2.8 },
];

const BUILDER_SAMPLE_DATA = [
  { month: 'Jan', north_rev: 230, south_rev: 190, north_prof: 68, south_prof: 50 },
  { month: 'Feb', north_rev: 245, south_rev: 220, north_prof: 74, south_prof: 58 },
  { month: 'Mar', north_rev: 288, south_rev: 230, north_prof: 89, south_prof: 60 },
  { month: 'Apr', north_rev: 262, south_rev: 230, north_prof: 79, south_prof: 59 },
  { month: 'May', north_rev: 324, south_rev: 260, north_prof: 102, south_prof: 69 },
  { month: 'Jun', north_rev: 352, south_rev: 290, north_prof: 114, south_prof: 80 },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  onGetStarted,
  onExploreDemo,
  onTryAiAnalyst,
  onRunDataset,
  onOpenBuilder,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [activeStage, setActiveStage] = useState(0);
  const [activeDomain, setActiveDomain] = useState<DemoDomain>('ecommerce');
  const [builderChartType, setBuilderChartType] = useState<'bar' | 'area'>('bar');
  const [builderMetric, setBuilderMetric] = useState<'revenue' | 'profit'>('revenue');
  const [builderRegion, setBuilderRegion] = useState<'All' | 'North' | 'South'>('All');

  const domainData = DEMO_DASHBOARDS[activeDomain];
  const ct = EDITORIAL_CHART_THEME;

  const filteredBuilderData = BUILDER_SAMPLE_DATA.map((d) => {
    const rev =
      builderRegion === 'North'
        ? d.north_rev
        : builderRegion === 'South'
        ? d.south_rev
        : d.north_rev + d.south_rev;
    const prof =
      builderRegion === 'North'
        ? d.north_prof
        : builderRegion === 'South'
        ? d.south_prof
        : d.north_prof + d.south_prof;
    return {
      month: d.month,
      value: builderMetric === 'revenue' ? rev : prof,
    };
  });

  const builderTotal = filteredBuilderData.reduce((s, x) => s + x.value, 0);
  const builderAvg = Math.round(builderTotal / filteredBuilderData.length);
  const builderPeak = filteredBuilderData.reduce((best, cur) => (cur.value > best.value ? cur : best), filteredBuilderData[0]);

  // Cohesive GSAP + ScrollTrigger entrance & scroll-reveal choreography
  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || !rootRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from('.cine-hero-reveal', {
        y: 26,
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      gsap.utils.toArray<HTMLElement>('.cine-reveal').forEach((el) => {
        gsap.from(el, {
          y: 34,
          opacity: 0,
          duration: 0.8,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 86%',
            once: true,
          },
        });
      });

      gsap.to('.cine-parallax-word', {
        xPercent: -6,
        ease: 'none',
        scrollTrigger: {
          trigger: '#typographic-break',
          start: 'top bottom',
          end: 'bottom top',
          scrub: 0.6,
        },
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={rootRef} className="min-h-screen bg-[#EDEBE3] text-[#242B25] overflow-x-hidden">
      {/* Minimal Editorial Sticky Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#D9DBD2]/90 bg-[#EDEBE3]/92 backdrop-blur-md">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <BrandMark />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="px-3 py-2 rounded-lg text-xs font-semibold text-[#35483D] hover:text-[#174B3A] transition-colors whitespace-nowrap"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="btn-forest px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              Open Workspace
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* ====================================================================
          HERO — FULL-SCREEN EDITORIAL FIRST IMPRESSION (#EDEBE3 Warm Stone)
         ==================================================================== */}
      <section className="relative min-h-[calc(100vh-4rem)] flex flex-col justify-center overflow-hidden bg-[#EDEBE3]">
        {/* Oversized Editorial Background Watermark */}
        <div
          aria-hidden="true"
          className="cine-watermark pointer-events-none select-none absolute -top-4 left-1/2 -translate-x-1/2 w-full text-center text-[#242B25]/[0.045] whitespace-nowrap"
        >
          INSIGHT. BEYOND DATA.
        </div>

        <div className="relative z-10 max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-14 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-5 space-y-6">
              <div className="cine-hero-reveal inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C7D8C5]/60 border border-[#A6B49B]/50 text-[#174B3A] text-[11px] font-semibold uppercase tracking-[0.14em]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#314C3C]" />
                Your Data. Your AI Analyst. Your Decisions.
              </div>

              <h1 className="cine-hero-reveal cine-hero-display text-[#242B25]">
                Every dataset
                <br />
                <span className="italic text-[#314C3C]">has a story.</span>
              </h1>

              <p className="cine-hero-reveal text-[15.5px] leading-[1.68] text-[#48574E] max-w-md">
                Transform raw information into meaningful intelligence with your AI-powered analytics workspace — built
                for deterministic accuracy, visual clarity, and executive decisions.
              </p>

              <div className="cine-hero-reveal flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="btn-forest px-6 py-3.5 text-sm inline-flex items-center gap-2 shadow-editorial"
                >
                  Explore Ready Analyst AI
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#the-idea"
                  className="px-5 py-3.5 rounded-lg border border-[#C8CCC1] bg-[#F5F2EA] hover:border-[#314C3C] text-sm font-semibold text-[#242B25] inline-flex items-center gap-2 transition-colors"
                >
                  See How It Works
                  <ArrowDown className="w-4 h-4 text-[#314C3C]" />
                </a>
              </div>
            </div>

            <div className="cine-hero-reveal lg:col-span-7">
              <CinematicDataCenterpiece />
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 01 — THE IDEA (#F5F2EA Soft Ivory)
         ==================================================================== */}
      <section id="the-idea" className="border-t border-[#D9DBD2] bg-[#F5F2EA] py-24 lg:py-32">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid lg:grid-cols-12 gap-12 items-start">
            <div className="cine-reveal lg:col-span-5 space-y-4">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#314C3C]">
                01 — The Idea
              </div>
              <h2 className="cine-section-display text-[#242B25]">
                From raw numbers
                <br />
                to <span className="italic text-[#314C3C]">clear decisions.</span>
              </h2>
            </div>

            <div className="cine-reveal lg:col-span-7 space-y-8">
              <p className="text-lg sm:text-xl leading-[1.65] text-[#35483D] font-display font-medium">
                Most analytics workflows stall between messy spreadsheets and executive slide decks. Ready Analyst AI
                unifies ingestion, cleaning, statistical testing, interactive BI dashboards, and report exports into a
                single autonomous workspace.
              </p>

              <div className="grid sm:grid-cols-3 gap-4 pt-2">
                <div className="p-5 rounded-xl bg-[#EDEBE3] border border-[#D9DBD2] space-y-2">
                  <div className="font-serifDisplay text-3xl text-[#314C3C]">01</div>
                  <div className="text-sm font-semibold text-[#242B25]">Zero Fabrication</div>
                  <p className="text-xs leading-relaxed text-[#65736B]">
                    Every KPI, p-value, and reconciliation count is computed deterministically in Python — never guessed.
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-[#C7D8C5]/45 border border-[#A6B49B]/50 space-y-2">
                  <div className="font-serifDisplay text-3xl text-[#314C3C]">02</div>
                  <div className="text-sm font-semibold text-[#242B25]">Audit-First Cleaning</div>
                  <p className="text-xs leading-relaxed text-[#526058]">
                    Original files are preserved untouched while missing values, duplicates, and outliers are tracked.
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-[#252923] text-[#F5F2EA] space-y-2">
                  <div className="font-serifDisplay text-3xl text-[#D8A76A]">03</div>
                  <div className="text-sm font-semibold text-[#F5F2EA]">Zero Mandatory API Cost</div>
                  <p className="text-xs leading-relaxed text-[#C7D8C5]">
                    Full statistical & BI capabilities run locally with optional Gemini or Ollama enrichment.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 02 — THE AI PIPELINE (#252923 Cinematic Charcoal)
         ==================================================================== */}
      <section id="pipeline" className="bg-[#252923] text-[#F5F2EA] py-24 lg:py-32">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-12">
          <div className="cine-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D8A76A]">
                02 — Autonomous Architecture
              </div>
              <h2 className="cine-section-display text-[#F5F2EA]">
                Seven analytical stages.
                <br />
                <span className="italic text-[#C7D8C5]">Four cost-optimized agents.</span>
              </h2>
            </div>
            <p className="text-sm text-[#A6B49B] max-w-md leading-relaxed">
              Select any stage below to inspect how LangGraph orchestrates our 7-stage lifecycle across 4 consolidated
              agents for lower latency and zero wasted compute.
            </p>
          </div>

          <div className="cine-reveal grid lg:grid-cols-12 gap-8 items-start">
            {/* Connected 7-Stage List */}
            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-3">
              {SEVEN_STAGES.map((st, idx) => {
                const isSelected = activeStage === idx;
                return (
                  <button
                    key={st.num}
                    type="button"
                    onClick={() => setActiveStage(idx)}
                    className={`text-left p-4 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-[#314C3C] border-[#C7D8C5] text-[#F5F2EA]'
                        : 'bg-white/[0.03] border-white/10 text-[#C7D8C5] hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-serifDisplay text-2xl text-[#D8A76A]">{st.num}</span>
                      <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-black/25 text-[#C7D8C5]">
                        {st.group}
                      </span>
                    </div>
                    <div className="mt-2 font-display text-sm font-semibold text-[#F5F2EA]">{st.name}</div>
                  </button>
                );
              })}
            </div>

            {/* Active Stage Spotlight Card */}
            <div className="lg:col-span-5 rounded-2xl border border-[#A6B49B]/30 bg-[#1D211C] p-7 space-y-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <span className="font-serifDisplay text-5xl text-[#D8A76A]">
                  {SEVEN_STAGES[activeStage].num}
                </span>
                <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#314C3C] text-[#F5F2EA]">
                  {SEVEN_STAGES[activeStage].group}
                </span>
              </div>
              <h3 className="font-serifDisplay text-3xl text-[#F5F2EA]">{SEVEN_STAGES[activeStage].name}</h3>
              <p className="text-sm leading-relaxed text-[#C7D8C5]">{SEVEN_STAGES[activeStage].desc}</p>
              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-[#A6B49B]">
                <span>Illustrative workflow preview</span>
                <button
                  type="button"
                  onClick={onRunDataset || onSignIn}
                  className="text-[#D8A76A] hover:underline font-semibold inline-flex items-center gap-1"
                >
                  Run on your dataset <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 03 — SEE DATA TRANSFORM (#EDEBE3 Warm Stone)
         ==================================================================== */}
      <section id="transform" className="bg-[#EDEBE3] py-24 lg:py-32 border-b border-[#D9DBD2]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-12">
          <div className="cine-reveal max-w-2xl space-y-3">
            <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#314C3C]">
              03 — See Data Transform
            </div>
            <h2 className="cine-section-display text-[#242B25]">
              Messy spreadsheets in.
              <br />
              <span className="italic text-[#314C3C]">Audited intelligence out.</span>
            </h2>
          </div>

          <div className="cine-reveal grid lg:grid-cols-2 gap-6 items-stretch">
            {/* Before: Raw Messy Dataset */}
            <div className="rounded-2xl border border-[#D9DBD2] bg-[#F5F2EA] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-widest text-[#A3423C]">
                  Before · Raw Upload (Illustrative)
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#C65C55]/15 text-[#A3423C]">
                  4 Issues Detected
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse font-mono">
                  <thead>
                    <tr className="border-b border-[#D9DBD2] text-[#65736B]">
                      <th className="py-2 pr-3">date</th>
                      <th className="py-2 pr-3">channel</th>
                      <th className="py-2 pr-3">revenue</th>
                      <th className="py-2">status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9DBD2]/70">
                    <tr>
                      <td className="py-2 pr-3">2025/01/10</td>
                      <td className="py-2 pr-3 bg-[#E6B878]/25">online </td>
                      <td className="py-2 pr-3">120,000</td>
                      <td className="py-2 text-[#C58B35]">casing</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-3">2025-01-10</td>
                      <td className="py-2 pr-3">Online</td>
                      <td className="py-2 pr-3 bg-[#C65C55]/15 text-[#A3423C]">NULL</td>
                      <td className="py-2 text-[#A3423C]">missing</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-3">2025-02-05</td>
                      <td className="py-2 pr-3">Retail</td>
                      <td className="py-2 pr-3">88,000</td>
                      <td className="py-2 text-[#65736B]">ok</td>
                    </tr>
                    <tr className="bg-[#C65C55]/10">
                      <td className="py-2 pr-3">2025-02-05</td>
                      <td className="py-2 pr-3">Retail</td>
                      <td className="py-2 pr-3">88,000</td>
                      <td className="py-2 text-[#A3423C]">duplicate</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* After: Clean Structured Dataset */}
            <div className="rounded-2xl border border-[#A6B49B] bg-[#FDFDFC] p-6 space-y-4 shadow-editorial">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-widest text-[#314C3C]">
                  After · Cleaned & Reconciled
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#C7D8C5] text-[#174B3A]">
                  Audit Logged
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse font-mono">
                  <thead>
                    <tr className="border-b border-[#D9DBD2] text-[#65736B]">
                      <th className="py-2 pr-3">order_date</th>
                      <th className="py-2 pr-3">channel</th>
                      <th className="py-2 pr-3">revenue</th>
                      <th className="py-2">action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9DBD2]/70 text-[#242B25]">
                    <tr>
                      <td className="py-2 pr-3">2025-01-10</td>
                      <td className="py-2 pr-3 text-[#314C3C] font-semibold">Online</td>
                      <td className="py-2 pr-3">120,000.00</td>
                      <td className="py-2 text-[#26845A]">standardized</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-3">2025-01-10</td>
                      <td className="py-2 pr-3">Online</td>
                      <td className="py-2 pr-3 text-[#314C3C] font-semibold">104,000.00</td>
                      <td className="py-2 text-[#26845A]">median imputed</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-3">2025-02-05</td>
                      <td className="py-2 pr-3">Retail</td>
                      <td className="py-2 pr-3">88,000.00</td>
                      <td className="py-2 text-[#26845A]">verified</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="pt-2 flex flex-wrap gap-3 text-[11px] text-[#526058]">
                <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-[#26845A]" /> 1 duplicate removed</span>
                <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-[#26845A]" /> 1 null imputed</span>
                <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-[#26845A]" /> Original file preserved</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 04 — FULL-SCREEN ANALYTICS SHOWCASE (#314C3C Forest Green)
         ==================================================================== */}
      <section id="dashboards" className="bg-[#314C3C] text-[#F5F2EA] py-24 lg:py-32">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="cine-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D8A76A]">
                04 — Full-Screen Analytics Showcase
              </div>
              <h2 className="cine-section-display text-[#F5F2EA]">
                Domain dashboards built
                <br />
                <span className="italic text-[#C7D8C5]">from your schema.</span>
              </h2>
            </div>

            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Dashboard domain templates">
              {(Object.keys(DEMO_DASHBOARDS) as DemoDomain[]).map((key) => {
                const isSelected = activeDomain === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveDomain(key)}
                    className={`ra-pill-dark px-3.5 py-2 text-xs ${isSelected ? 'ra-pill-dark-selected' : ''}`}
                  >
                    {DEMO_DASHBOARDS[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="cine-reveal rounded-2xl bg-[#F5F2EA] text-[#242B25] p-6 sm:p-8 shadow-editorial-lg space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9DBD2] pb-4">
              <div>
                <h3 className="font-serifDisplay text-2xl sm:text-3xl text-[#242B25]">{domainData.label} Brief</h3>
                <p className="text-xs text-[#65736B] mt-0.5">{domainData.subtitle}</p>
              </div>
              <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#D8A76A]/25 text-[#7A5218] border border-[#D8A76A]/50">
                Sample Demonstration Data
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {domainData.kpis.map((k, i) => (
                <div
                  key={k.label}
                  className={`p-4 rounded-xl border ${
                    i === 0 ? 'bg-[#C7D8C5]/45 border-[#A6B49B]' : 'bg-[#EDEBE3] border-[#D9DBD2]'
                  }`}
                >
                  <div className="ra-meta">{k.label}</div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-[#242B25] mt-1.5 tabular-nums">
                    {k.value}
                  </div>
                  <div className="text-xs text-[#314C3C] font-medium mt-1">{k.note}</div>
                </div>
              ))}
            </div>

            <div className="h-72 w-full">
              <div className="text-xs font-semibold text-[#526058] mb-2">{domainData.seriesLabel}</div>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={domainData.data}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
                  <YAxis tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: ct.tooltipBg,
                      borderColor: ct.tooltipBorder,
                      color: ct.tooltipText,
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="primary" name="Current Period" fill={CHART_PALETTE[0]} radius={[5, 5, 0, 0]} />
                  <Bar dataKey="secondary" name="Prior Baseline" fill={CHART_PALETTE[1]} radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 05 — AI ANALYST (#F5F2EA Soft Ivory)
         ==================================================================== */}
      <section id="ai-analyst" className="bg-[#F5F2EA] py-24 lg:py-32 border-b border-[#D9DBD2]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 grid lg:grid-cols-12 gap-12 items-center">
          <div className="cine-reveal lg:col-span-5 space-y-5">
            <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#314C3C]">
              05 — Conversational Intelligence
            </div>
            <h2 className="cine-section-display text-[#242B25]">
              Ask better questions.
              <br />
              <span className="italic text-[#314C3C]">Find better answers.</span>
            </h2>
            <p className="text-sm leading-relaxed text-[#526058]">
              Query your cleaned dataset in plain English. Ready Analyst AI pairs natural-language explanations with
              computed totals, inline charts, and transparent statistical caveats.
            </p>
            <button
              type="button"
              onClick={onTryAiAnalyst || onSignIn}
              className="btn-forest px-5 py-3 text-xs inline-flex items-center gap-2"
            >
              <MessageSquareText className="w-4 h-4" />
              Try AI Analyst on Your Data
            </button>
          </div>

          <div className="cine-reveal lg:col-span-7">
            <div className="rounded-2xl border border-[#D9DBD2] bg-[#FDFDFC] p-6 shadow-editorial-lg space-y-4">
              <div className="flex justify-end">
                <div className="px-4 py-2.5 rounded-xl bg-[#174B3A] text-white text-xs font-medium max-w-md">
                  What is driving the change in monthly revenue?
                </div>
              </div>

              <div className="rounded-xl bg-[#DCE8DF]/75 border border-[#C4D6C9] p-5 space-y-4">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#174B3A]">
                  <span>AI Analyst · Illustrative Evidence Preview</span>
                  <span className="font-mono">Deterministic Python</span>
                </div>
                <p className="text-[13.5px] leading-[1.6] text-[#242B25]">
                  Revenue growth is led by <strong>Laptop</strong> (₹13.2M, 37.3% share) and{' '}
                  <strong>Smartphone</strong> (₹8.9M). Units sold correlate strongly with profit (<code>r = 0.93</code>
                  ), while one-way ANOVA confirms significant differences across product tiers.
                </p>
                <div className="h-44 w-full bg-[#FDFDFC] rounded-lg p-3 border border-[#D9DBD2]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={AI_DEMO_CHART}>
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: ct.tick }} />
                      <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                      <Tooltip />
                      <Bar dataKey="value" name="Revenue (₹M)" fill="#174B3A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="text-[11px] text-[#526058]">
                  Note: Correlation identifies association, not causation. Real answers run exclusively on your uploaded
                  dataset.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 06 — INTERACTIVE DASHBOARD BUILDER (#252923 Charcoal)
         ==================================================================== */}
      <section className="bg-[#252923] text-[#F5F2EA] py-24 lg:py-32">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="cine-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D8A76A]">
                06 — Ready Dash Builder
              </div>
              <h2 className="cine-section-display text-[#F5F2EA]">
                Edit every chart, slicer
                <br />
                <span className="italic text-[#C7D8C5]">and KPI visually.</span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#C7D8C5]">Chart</span>
                {(['bar', 'area'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={builderChartType === t}
                    onClick={() => setBuilderChartType(t)}
                    className={`ra-pill-dark px-3 py-1.5 text-xs capitalize ${builderChartType === t ? 'ra-pill-dark-selected' : ''}`}
                  >
                    {t} Chart
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#C7D8C5]">Metric</span>
                {(['revenue', 'profit'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={builderMetric === m}
                    onClick={() => setBuilderMetric(m)}
                    className={`ra-pill-dark px-3 py-1.5 text-xs capitalize ${builderMetric === m ? 'ra-pill-dark-selected' : ''}`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#C7D8C5]">Region</span>
                {(['All', 'North', 'South'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={builderRegion === r}
                    onClick={() => setBuilderRegion(r)}
                    className={`ra-pill-dark px-3 py-1.5 text-xs ${builderRegion === r ? 'ra-pill-dark-selected' : ''}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="cine-reveal rounded-2xl bg-[#F5F2EA] text-[#242B25] p-6 sm:p-8 shadow-editorial-lg space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#D9DBD2]">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <BarChart3 className="w-4 h-4 text-[#174B3A]" />
                Monthly {builderMetric === 'revenue' ? 'Revenue ($K)' : 'Profit ($K)'} · Region: {builderRegion}
              </div>
              <button
                type="button"
                onClick={onOpenBuilder || onSignIn}
                className="btn-forest px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
              >
                Open Full Builder <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Live Reactive Summary Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-[#EDEBE3] border border-[#D9DBD2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#65736B]">
                  6-Month Total ({builderMetric})
                </div>
                <div className="font-display text-xl font-bold text-[#242B25] tabular-nums mt-0.5">
                  ${builderTotal.toLocaleString()}K
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#EDEBE3] border border-[#D9DBD2]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#65736B]">
                  Monthly Average
                </div>
                <div className="font-display text-xl font-bold text-[#242B25] tabular-nums mt-0.5">
                  ${builderAvg.toLocaleString()}K
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#C7D8C5]/50 border border-[#A6B49B]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#174B3A]">
                  Peak Month
                </div>
                <div className="font-display text-xl font-bold text-[#174B3A] tabular-nums mt-0.5">
                  {builderPeak.month} (${builderPeak.value}K)
                </div>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer key={`${builderChartType}-${builderMetric}-${builderRegion}`} width="100%" height="100%">
                {builderChartType === 'bar' ? (
                  <BarChart data={filteredBuilderData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
                    <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                    <Tooltip
                      formatter={(val: any) => [`$${val}K`, builderMetric === 'revenue' ? 'Revenue' : 'Profit']}
                      contentStyle={{
                        backgroundColor: ct.tooltipBg,
                        borderColor: ct.tooltipBorder,
                        color: ct.tooltipText,
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="value"
                      name={builderMetric === 'revenue' ? 'Revenue ($K)' : 'Profit ($K)'}
                      fill={builderMetric === 'revenue' ? '#314C3C' : '#C58B35'}
                      radius={[5, 5, 0, 0]}
                    />
                  </BarChart>
                ) : (
                  <AreaChart data={filteredBuilderData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
                    <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                    <Tooltip
                      formatter={(val: any) => [`$${val}K`, builderMetric === 'revenue' ? 'Revenue' : 'Profit']}
                      contentStyle={{
                        backgroundColor: ct.tooltipBg,
                        borderColor: ct.tooltipBorder,
                        color: ct.tooltipText,
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      name={builderMetric === 'revenue' ? 'Revenue ($K)' : 'Profit ($K)'}
                      stroke={builderMetric === 'revenue' ? '#314C3C' : '#C58B35'}
                      strokeWidth={2.4}
                      fill={builderMetric === 'revenue' ? '#C7D8C5' : '#E6B878'}
                      fillOpacity={0.5}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 07 — TYPOGRAPHIC VISUAL BREAK (#EDEBE3 Warm Stone)
         ==================================================================== */}
      <section id="typographic-break" className="bg-[#EDEBE3] py-24 lg:py-32 overflow-hidden border-y border-[#D9DBD2]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
          <div className="cine-parallax-word font-serifDisplay text-[clamp(3rem,8.5vw,7.5rem)] leading-[0.95] tracking-[-0.025em] text-[#242B25]">
            OPEN. <span className="italic text-[#314C3C]">CLEAR.</span> ACTIONABLE.
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-[#D9DBD2]">
            <p className="text-sm text-[#526058] max-w-lg">
              DATA IS THE BEGINNING. Ready Analyst AI turns every CSV, Excel workbook, and SQLite database into an
              auditable analytical narrative.
            </p>
            <button
              type="button"
              onClick={onExploreDemo}
              className="text-xs font-semibold uppercase tracking-widest text-[#174B3A] hover:underline inline-flex items-center gap-1.5"
            >
              Jump to Showcase <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 08 — FINAL BRAND REVEAL (#252923 Deep Charcoal)
         ==================================================================== */}
      <footer className="bg-[#252923] text-[#F5F2EA] pt-24 pb-14">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 space-y-12">
          <div className="cine-reveal space-y-6">
            <div className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#D8A76A]">
              See the signal. Understand the story.
            </div>
            <div className="font-serifDisplay text-[clamp(3.6rem,10.5vw,9.5rem)] leading-[0.92] tracking-[-0.03em] text-[#F5F2EA]">
              READY
              <br />
              <span className="text-[#C7D8C5]">ANALYST AI</span>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-4">
              <button
                type="button"
                onClick={onGetStarted}
                className="px-6 py-3.5 rounded-lg bg-[#F5F2EA] text-[#242B25] hover:bg-[#C7D8C5] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                Get Started Free
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="px-6 py-3.5 rounded-lg border border-white/25 text-[#F5F2EA] hover:bg-white/10 text-sm font-semibold transition-colors"
              >
                Explore Workspace
              </button>
              <a
                href="https://github.com/Sagar9576/Ready_Analyst_AI"
                target="_blank"
                rel="noreferrer"
                className="px-5 py-3.5 rounded-lg border border-white/25 text-[#E3EAE3] hover:text-[#FFFFFF] hover:border-white/50 text-sm font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                GitHub Repository
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="pt-8 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#C7D8C5]">
            <span>Ready Analyst AI — Modern Editorial Intelligence</span>
            <span>Your Data. Your AI Analyst. Your Decisions.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
