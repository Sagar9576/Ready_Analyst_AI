import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Layers,
  MessageSquareText,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  TrendingUp,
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
import { CHART_PALETTE, EDITORIAL_CHART_THEME } from '../lib/theme';

interface LandingPageProps {
  onSignIn: () => void;
  onGetStarted: () => void;
  onExploreDemo: () => void;
}

const SEVEN_AGENTS = [
  { step: '01', name: 'Data Understanding', desc: 'Infers schema, semantic column roles, identifiers & business domain.' },
  { step: '02', name: 'Data Cleaning', desc: 'Tracks nulls, removes duplicates, reconciles invalid entries & outliers.' },
  { step: '03', name: 'Data Transformation', desc: 'Standardizes dates, extracts time features & prepares clean structures.' },
  { step: '04', name: 'Exploratory Analysis', desc: 'Computes distributions, quartiles, group comparisons & trends.' },
  { step: '05', name: 'Statistical Analysis', desc: 'Runs Pearson/Spearman, ANOVA, t-tests, chi-square & effect sizes.' },
  { step: '06', name: 'Visualization Engine', desc: 'Selects domain-appropriate charts, KPIs & interactive slicers.' },
  { step: '07', name: 'Insight Reporting', desc: 'Synthesizes findings, recommendations & validated PDF/Excel reports.' },
];

type DemoDomain = 'hr' | 'railway' | 'ecommerce' | 'healthcare' | 'entertainment' | 'sports';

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
    subtitle: 'Sample demonstration dataset — Sales, repeat orders & channel efficiency',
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
    subtitle: 'Sample demonstration dataset — Workforce retention & department distribution',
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
    label: 'Railway & Transport',
    subtitle: 'Sample demonstration dataset — Corridor bookings & occupancy',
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
    subtitle: 'Sample demonstration dataset — Admissions, bed utilization & wait times',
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
    subtitle: 'Sample demonstration dataset — Catalog growth & viewer scores',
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
    subtitle: 'Sample demonstration dataset — Phase scoring & bowling economy',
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

const HERO_TREND = [
  { period: 'Jan', revenue: 410, margin: 280 },
  { period: 'Feb', revenue: 455, margin: 310 },
  { period: 'Mar', revenue: 498, margin: 335 },
  { period: 'Apr', revenue: 486, margin: 325 },
  { period: 'May', revenue: 562, margin: 380 },
  { period: 'Jun', revenue: 628, margin: 420 },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onSignIn, onGetStarted, onExploreDemo }) => {
  const [activeDomain, setActiveDomain] = useState<DemoDomain>('ecommerce');
  const domainData = DEMO_DASHBOARDS[activeDomain];
  const ct = EDITORIAL_CHART_THEME;

  return (
    <div className="min-h-screen bg-ed-canvas text-ed-ink overflow-x-hidden">
      {/* Editorial Top Bar */}
      <header className="sticky top-0 z-40 border-b border-ed-border bg-ed-canvas/92 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <BrandMark />

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-ed-inkSecondary">
            <a href="#pipeline" className="hover:text-ed-forest transition-colors">Pipeline</a>
            <a href="#dashboards" className="hover:text-ed-forest transition-colors">Dashboards</a>
            <a href="#workspace" className="hover:text-ed-forest transition-colors">AI & BI Studio</a>
            <a href="#architecture" className="hover:text-ed-forest transition-colors">Architecture</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="px-3 py-2 rounded-lg text-xs font-semibold text-ed-inkSecondary hover:text-ed-forest transition-colors whitespace-nowrap"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="btn-forest px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              Get started
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* 1. Editorial Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-20 lg:pt-20 lg:pb-24">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-ed-sage border border-[#C6D8CB] text-ed-forest text-[11px] font-semibold tracking-wide">
              <span className="w-1.5 h-1.5 rounded-full bg-ed-forest" />
              Your Data. Your AI Analyst. Your Decisions.
            </div>

            <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.6rem] font-semibold tracking-tight text-ed-ink leading-[1.06]">
              Make Your Data Work <span className="text-ed-forest italic">Smarter.</span>
            </h1>

            <p className="text-base sm:text-lg text-ed-inkSecondary leading-relaxed max-w-xl">
              An intelligent analytics workspace that transforms raw datasets into clear insights, interactive
              dashboards and better business decisions.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onGetStarted}
                className="btn-forest px-6 py-3 text-sm inline-flex items-center gap-2 shadow-editorial"
              >
                Start Analyzing
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onExploreDemo}
                className="px-6 py-3 rounded-lg border border-ed-border bg-ed-surface hover:border-ed-emerald text-sm font-semibold text-ed-ink inline-flex items-center gap-2 transition-colors"
              >
                <Play className="w-4 h-4 text-ed-forest" />
                Explore Dashboards
              </button>
            </div>

            <div className="pt-4 grid grid-cols-3 gap-4 border-t border-ed-border max-w-lg">
              <div>
                <div className="font-editorial text-xl font-semibold text-ed-forest">7 Stages</div>
                <div className="text-[11px] text-ed-inkMuted">Autonomous lifecycle</div>
              </div>
              <div>
                <div className="font-editorial text-xl font-semibold text-ed-forest">100%</div>
                <div className="text-[11px] text-ed-inkMuted">Deterministic Python math</div>
              </div>
              <div>
                <div className="font-editorial text-xl font-semibold text-ed-forest">Zero Cost</div>
                <div className="text-[11px] text-ed-inkMuted">No mandatory paid LLM</div>
              </div>
            </div>
          </div>

          {/* Layered Editorial Workspace Preview */}
          <div className="lg:col-span-6">
            <div className="p-3 rounded-2xl bg-ed-sage/75 border border-[#C8D8CC] shadow-editorial-lg">
              <div className="card-surface p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-ed-border pb-3.5">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-widest text-ed-inkMuted">
                      Executive Intelligence Brief
                    </div>
                    <div className="text-sm font-semibold text-ed-ink mt-0.5">
                      Quarterly Performance & Margin Analysis
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-ed-sage text-ed-forest">
                    Sample Preview
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-ed-canvasSoft border border-ed-border">
                    <div className="text-[10px] uppercase tracking-wider text-ed-inkMuted font-semibold">Revenue</div>
                    <div className="font-editorial text-xl font-semibold text-ed-ink mt-1 tabular-nums">$3.04M</div>
                    <div className="text-[11px] text-ed-success font-medium mt-0.5">+18.4% trend</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-ed-sage/60 border border-[#C8D8CC]">
                    <div className="text-[10px] uppercase tracking-wider text-ed-forest font-semibold">Quality Score</div>
                    <div className="font-editorial text-xl font-semibold text-ed-forest mt-1 tabular-nums">96.4</div>
                    <div className="text-[11px] text-ed-inkSecondary mt-0.5">Verified audit</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#E6B878]/20 border border-[#E6B878]/45">
                    <div className="text-[10px] uppercase tracking-wider text-[#8C5E1A] font-semibold">Anomalies</div>
                    <div className="font-editorial text-xl font-semibold text-ed-ink mt-1 tabular-nums">12</div>
                    <div className="text-[11px] text-ed-inkSecondary mt-0.5">Flagged safely</div>
                  </div>
                </div>

                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={HERO_TREND}>
                      <defs>
                        <linearGradient id="edForestGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#174B3A" stopOpacity={0.22} />
                          <stop offset="95%" stopColor="#174B3A" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                      <XAxis dataKey="period" tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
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
                      <Area type="monotone" dataKey="revenue" name="Revenue ($K)" stroke="#174B3A" strokeWidth={2.2} fill="url(#edForestGrad)" />
                      <Area type="monotone" dataKey="margin" name="Gross Margin ($K)" stroke="#4D8B72" strokeWidth={1.8} fill="none" strokeDasharray="4 4" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2 & 3. How It Works + Seven-Agent Analytics Pipeline */}
      <section id="pipeline" className="border-y border-ed-border bg-ed-canvasSoft py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-ed-emerald">
              Seven-Stage Autonomous Pipeline
            </span>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-ed-ink leading-tight">
              Every dataset passes through a transparent, auditable analytical workflow.
            </h2>
            <p className="text-sm text-ed-inkSecondary">
              Raw files are never overwritten. Every cleaning action, statistical test, and visualization is logged and
              reconciled against deterministic Python computations.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-7 gap-3">
            {SEVEN_AGENTS.map((a, idx) => (
              <div
                key={a.step}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                  idx % 2 === 0
                    ? 'bg-ed-surface border-ed-border shadow-editorial'
                    : 'bg-ed-sage/55 border-[#C8D8CC]'
                }`}
              >
                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono font-bold tracking-wider text-ed-forest">
                    STAGE {a.step}
                  </span>
                  <h3 className="text-sm font-semibold text-ed-ink leading-snug">{a.name}</h3>
                  <p className="text-xs text-ed-inkSecondary leading-relaxed">{a.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Interactive Dashboards Showcase */}
      <section id="dashboards" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-xl">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-ed-emerald">
              Ready Dash Studio
            </span>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-ed-ink">
              Domain-aware dashboards built automatically from your columns.
            </h2>
            <p className="text-xs text-ed-inkSecondary">
              Interactive previews below use clearly labelled demonstration datasets to illustrate domain templates.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(DEMO_DASHBOARDS) as DemoDomain[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveDomain(key)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeDomain === key
                    ? 'bg-ed-forest text-[#FDFDFC]'
                    : 'bg-ed-surface border border-ed-border text-ed-inkSecondary hover:text-ed-forest'
                }`}
              >
                {DEMO_DASHBOARDS[key].label}
              </button>
            ))}
          </div>
        </div>

        <div className="card-surface p-6 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ed-border pb-4">
            <div>
              <h3 className="font-editorial text-xl font-semibold text-ed-ink">{domainData.label} Brief</h3>
              <p className="text-xs text-ed-inkMuted mt-0.5">{domainData.subtitle}</p>
            </div>
            <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#E6B878]/25 text-[#8C5E1A] border border-[#E6B878]/50">
              Demonstration Data
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {domainData.kpis.map((k, i) => (
              <div
                key={k.label}
                className={`p-4 rounded-xl border ${
                  i === 0 ? 'bg-ed-sage/60 border-[#C8D8CC]' : 'bg-ed-canvasSoft border-ed-border'
                }`}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ed-inkMuted">{k.label}</div>
                <div className="font-editorial text-2xl font-semibold text-ed-ink mt-1 tabular-nums">{k.value}</div>
                <div className="text-xs text-ed-emerald font-medium mt-0.5">{k.note}</div>
              </div>
            ))}
          </div>

          <div className="h-64 w-full">
            <div className="text-xs font-semibold text-ed-inkSecondary mb-2">{domainData.seriesLabel}</div>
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
      </section>

      {/* 5, 6 & 7. AI Analyst + BI/MIS Studio + Use Cases */}
      <section id="workspace" className="border-y border-ed-border bg-ed-surfaceAlt/60 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-3 gap-6">
          <div className="card-surface p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-ed-sage text-ed-forest flex items-center justify-center">
              <MessageSquareText className="w-5 h-5" />
            </div>
            <h3 className="font-editorial text-xl font-semibold text-ed-ink">AI Analyst Assistant</h3>
            <p className="text-xs text-ed-inkSecondary leading-relaxed">
              Ask natural-language questions about trends, top categories, outliers, and growth drivers. Every answer
              cites verified dataset evidence and explicitly notes statistical limitations.
            </p>
          </div>

          <div className="card-surface p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#B8D2E8]/45 text-[#2D5A85] flex items-center justify-center">
              <Table2 className="w-5 h-5" />
            </div>
            <h3 className="font-editorial text-xl font-semibold text-ed-ink">BI & MIS Studio</h3>
            <p className="text-xs text-ed-inkSecondary leading-relaxed">
              Build pivot tables, run read-only SQL queries, execute cardinality-checked multi-table JOINs, author
              DAX-style measures, and schedule recurring quality-monitored jobs.
            </p>
          </div>

          <div className="card-surface p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#D9C9E8]/55 text-[#5D4978] flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h3 className="font-editorial text-xl font-semibold text-ed-ink">Validated Executive Reports</h3>
            <p className="text-xs text-ed-inkSecondary leading-relaxed">
              Export 10-section PDF briefs and formula-injection-safe Excel workbooks backed by independent raw vs.
              cleaned reconciliation checks.
            </p>
          </div>
        </div>
      </section>

      {/* 8. Technology Architecture */}
      <section id="architecture" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: Database, title: 'Multi-Source Ingestion', desc: 'CSV, XLSX, XLS, JSON, SQLite & authenticated REST JSON connectors.' },
            { icon: TrendingUp, title: 'Scientific Python Core', desc: 'Pandas, NumPy, SciPy, Scikit-learn, Statsmodels & LangGraph.' },
            { icon: SlidersHorizontal, title: 'Visual Report Builder', desc: 'Drag-and-drop canvas, slicers, drill-down & saved dashboard versions.' },
            { icon: ShieldCheck, title: 'Enterprise Security', desc: 'JWT refresh rotation, RBAC, atomic rate limiting & Alembic migrations.' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="card-surface p-5 space-y-2.5">
                <Icon className="w-4 h-4 text-ed-forest" />
                <h4 className="text-sm font-semibold text-ed-ink">{item.title}</h4>
                <p className="text-xs text-ed-inkSecondary leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 9. Final Editorial CTA */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="rounded-2xl bg-ed-forest text-[#FDFDFC] p-10 sm:p-12 text-center space-y-5 shadow-editorial-lg">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-[#B9D6C5] text-[11px] font-semibold">
            <Layers className="w-3.5 h-3.5" />
            Ready Analyst AI
          </div>
          <h2 className="font-editorial text-3xl sm:text-4xl font-semibold leading-tight">
            Your next business insight starts with your data.
          </h2>
          <p className="text-sm text-[#DCE8DF] max-w-lg mx-auto">
            Create your isolated workspace, upload a dataset, and move from raw records to an executive-ready
            analytics brief in minutes.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGetStarted}
              className="px-6 py-3 rounded-lg bg-[#FDFDFC] text-ed-forest hover:bg-ed-sage text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              Create Free Workspace
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="px-6 py-3 rounded-lg border border-white/25 text-[#FDFDFC] hover:bg-white/10 text-sm font-semibold transition-colors"
            >
              Sign In
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-ed-border bg-ed-canvasSoft py-8 px-4 text-center text-xs text-ed-inkMuted">
        Ready Analyst AI — Modern Editorial Intelligence • Your Data. Your AI Analyst. Your Decisions.
      </footer>
    </div>
  );
};
