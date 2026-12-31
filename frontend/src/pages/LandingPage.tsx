import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Layers,
  MessageSquareText,
  Play,
  ShieldCheck,
  Sparkles,
  Table2,
  TrendingUp,
  UploadCloud,
  Wand2,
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
import { BrandMark, ThemeSwitcher } from '../components/BrandMark';
import { CHART_PALETTE, getChartTheme, useTheme } from '../lib/theme';

interface LandingPageProps {
  onSignIn: () => void;
  onGetStarted: () => void;
  onExploreDemo: () => void;
}

const PIPELINE_STEPS = [
  { step: '01', name: 'Upload', desc: 'CSV, XLSX, XLS, JSON, SQLite, REST' },
  { step: '02', name: 'Understand', desc: 'Schema, semantic types & domain' },
  { step: '03', name: 'Clean', desc: 'Nulls, duplicates, dates & outliers' },
  { step: '04', name: 'Transform', desc: 'Features, time parts & encoding' },
  { step: '05', name: 'Analyze', desc: 'EDA, correlations & hypothesis tests' },
  { step: '06', name: 'Visualize', desc: 'Dynamic domain-matched charts' },
  { step: '07', name: 'Insights', desc: 'Executive findings, PDF & Excel' },
];

const FEATURES = [
  { icon: Database, title: 'AI-Powered Data Understanding', desc: 'Automatically detects schema, numeric/categorical/date semantics, identifiers, and business domain.' },
  { icon: ShieldCheck, title: 'Automated Data Cleaning', desc: 'Reconciles duplicates, invalid values, and missing cells while preserving the original uploaded dataset.' },
  { icon: BarChart3, title: 'Exploratory Data Analysis', desc: 'Computes distributions, quartiles, trends, group comparisons, and anomalies deterministically in Python.' },
  { icon: TrendingUp, title: 'Statistical Analysis', desc: 'Runs Pearson/Spearman correlations, ANOVA, t-tests, chi-square, regression, and forecasting with effect sizes.' },
  { icon: Layers, title: 'Dynamic Dashboard Builder', desc: 'Auto-generates Ready Dash layouts with drag-and-drop editing, slicers, drill-down, and saved versions.' },
  { icon: Table2, title: 'BI & MIS Studio', desc: 'Interactive SQL Lab, Pivot Tables, multi-table JOINs, DAX-like formula studio, and scheduled reports.' },
  { icon: MessageSquareText, title: 'Natural-Language Analytics', desc: 'Ask plain-English questions and receive evidence-backed answers, charts, and statistical caveats.' },
  { icon: FileSpreadsheet, title: 'Validated Report Exports', desc: 'Exports multi-page PDF and Excel workbooks with formula-injection protection and reconciliation checks.' },
];

type DemoDomain = 'hr' | 'railway' | 'ecommerce' | 'healthcare' | 'entertainment' | 'sports';

const DEMO_DASHBOARDS: Record<
  DemoDomain,
  {
    label: string;
    subtitle: string;
    kpis: { label: string; value: string; delta: string }[];
    seriesLabel: string;
    data: { name: string; primary: number; secondary: number }[];
  }
> = {
  hr: {
    label: 'HR Analytics',
    subtitle: 'Demonstration dataset — Headcount, attrition & department retention',
    kpis: [
      { label: 'Total Employees', value: '1,240', delta: '+4.8% YoY' },
      { label: 'Attrition Rate', value: '6.5%', delta: '-0.9 pts' },
      { label: 'Avg Satisfaction', value: '4.2 / 5', delta: '+0.3 pts' },
      { label: 'Open Roles Filled', value: '92%', delta: 'On target' },
    ],
    seriesLabel: 'Headcount vs Retained by Department',
    data: [
      { name: 'Engineering', primary: 320, secondary: 304 },
      { name: 'Operations', primary: 280, secondary: 261 },
      { name: 'Sales', primary: 250, secondary: 229 },
      { name: 'Finance', primary: 230, secondary: 221 },
      { name: 'HR', primary: 160, secondary: 152 },
    ],
  },
  railway: {
    label: 'Railway Analytics',
    subtitle: 'Demonstration dataset — Bookings, occupancy & route revenue',
    kpis: [
      { label: 'Total Bookings', value: '20,480', delta: '+10.3%' },
      { label: 'Route Revenue', value: '₹5.3Cr', delta: '+10.7%' },
      { label: 'Avg Occupancy', value: '79.9%', delta: '+2.1%' },
      { label: 'On-Time Rate', value: '91.4%', delta: '+1.4%' },
    ],
    seriesLabel: 'Bookings by Top Corridor',
    data: [
      { name: 'DEL-MUM', primary: 4400, secondary: 3980 },
      { name: 'MUM-PUN', primary: 3820, secondary: 3510 },
      { name: 'LKO-DEL', primary: 2940, secondary: 2620 },
      { name: 'HWH-PRI', primary: 2410, secondary: 2150 },
      { name: 'HYD-BLR', primary: 2180, secondary: 1990 },
    ],
  },
  ecommerce: {
    label: 'E-Commerce',
    subtitle: 'Demonstration dataset — GMV, repeat customers & channel CAC',
    kpis: [
      { label: 'Gross Sales', value: '₹2.18M', delta: '+14.2%' },
      { label: 'Repeat Rate', value: '30.2%', delta: '+3.4%' },
      { label: 'Avg Order Value', value: '₹1,840', delta: '+5.1%' },
      { label: 'Blended CAC', value: '₹298', delta: '-8.2%' },
    ],
    seriesLabel: 'Revenue by Product Category (₹K)',
    data: [
      { name: 'Skincare', primary: 620, secondary: 490 },
      { name: 'Electronics', primary: 540, secondary: 460 },
      { name: 'Apparel', primary: 430, secondary: 375 },
      { name: 'Home', primary: 350, secondary: 310 },
      { name: 'Wellness', primary: 240, secondary: 205 },
    ],
  },
  healthcare: {
    label: 'Healthcare',
    subtitle: 'Demonstration dataset — Admissions, bed utilization & wait time',
    kpis: [
      { label: 'Monthly Admissions', value: '3,420', delta: '+3.1%' },
      { label: 'Bed Utilization', value: '84.6%', delta: 'Optimal' },
      { label: 'Avg Wait Time', value: '18 min', delta: '-4 min' },
      { label: 'Discharge Rate', value: '96.2%', delta: '+0.8%' },
    ],
    seriesLabel: 'Patient Volume by Department',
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
    subtitle: 'Demonstration dataset — Catalog titles, genre share & viewer ratings',
    kpis: [
      { label: 'Catalog Titles', value: '8,807', delta: '+620 new' },
      { label: 'Movies Share', value: '69.6%', delta: '6,131 titles' },
      { label: 'TV Series Share', value: '30.4%', delta: '2,676 titles' },
      { label: 'Avg Viewer Score', value: '7.4 / 10', delta: '+0.2 pts' },
    ],
    seriesLabel: 'Titles Added by Genre',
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
    subtitle: 'Demonstration dataset — Runs, strike rate, wickets & venue scoring',
    kpis: [
      { label: 'Total Runs', value: '14,820', delta: '74 matches' },
      { label: 'Avg Strike Rate', value: '142.6', delta: '+6.4' },
      { label: 'Total Wickets', value: '892', delta: '12.1 / match' },
      { label: 'Boundary Share', value: '61.4%', delta: '+2.3%' },
    ],
    seriesLabel: 'Runs Scored by Phase (Demo Season)',
    data: [
      { name: 'Powerplay', primary: 4210, secondary: 3920 },
      { name: 'Middle 7-15', primary: 5890, secondary: 5410 },
      { name: 'Death 16-20', primary: 4720, secondary: 4180 },
    ],
  },
};

const HERO_PREVIEW_DATA = [
  { month: 'Jan', revenue: 420, forecast: 410 },
  { month: 'Feb', revenue: 465, forecast: 455 },
  { month: 'Mar', revenue: 510, forecast: 495 },
  { month: 'Apr', revenue: 495, forecast: 515 },
  { month: 'May', revenue: 585, forecast: 560 },
  { month: 'Jun', revenue: 640, forecast: 625 },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onSignIn, onGetStarted, onExploreDemo }) => {
  const { resolvedTheme } = useTheme();
  const ct = getChartTheme(resolvedTheme);
  const [activeDomain, setActiveDomain] = useState<DemoDomain>('ecommerce');
  const domainData = DEMO_DASHBOARDS[activeDomain];

  return (
    <div className="min-h-screen bg-ra-bg text-ra-text relative overflow-x-hidden">
      {/* Subtle Ambient Emerald Glow */}
      <div
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[900px] h-[440px] rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, #10B981 0%, transparent 68%)' }}
      />

      {/* Sticky Navigation */}
      <header className="sticky top-0 z-40 border-b border-ra-border/80 bg-ra-bg/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <BrandMark />

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-ra-textSecondary">
            <a href="#product" className="hover:text-emeraldBrand-primary transition-colors">Product</a>
            <a href="#features" className="hover:text-emeraldBrand-primary transition-colors">Features</a>
            <a href="#solutions" className="hover:text-emeraldBrand-primary transition-colors">Solutions</a>
            <a href="#technology" className="hover:text-emeraldBrand-primary transition-colors">Technology</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeSwitcher compact />
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-ra-textSecondary hover:text-ra-text transition-colors"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="btn-emerald px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              Get started
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-20 lg:pt-24 lg:pb-24">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emeraldBrand-primary text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              Your Data. Your AI Analyst. Your Decisions.
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-extrabold tracking-tight text-ra-text leading-[1.08]">
              Turn Raw Data Into{' '}
              <span className="text-emeraldBrand-primary">Business Intelligence.</span>
            </h1>

            <p className="text-base sm:text-lg text-ra-textSecondary leading-relaxed max-w-xl">
              Upload your data. Let AI analyze, clean, visualize and explain it. Make better decisions with Ready
              Analyst AI.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onGetStarted}
                className="btn-emerald px-6 py-3 text-sm inline-flex items-center gap-2 shadow-emerald-glow"
              >
                Start Analyzing
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onExploreDemo}
                className="px-6 py-3 rounded-xl border border-ra-border bg-ra-surface hover:border-emeraldBrand-primary/50 text-sm font-semibold text-ra-text inline-flex items-center gap-2 transition-colors"
              >
                <Play className="w-4 h-4 text-emeraldBrand-primary" />
                Explore Demo
              </button>
            </div>

            <div className="pt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-ra-textMuted">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emeraldBrand-primary" />
                Deterministic Python calculations
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emeraldBrand-primary" />
                Zero-cost local analytics mode
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emeraldBrand-primary" />
                Tenant-isolated JWT workspaces
              </span>
            </div>
          </div>

          {/* Interactive Hero Dashboard Preview */}
          <div className="lg:col-span-6">
            <div className="card-surface p-5 sm:p-6 shadow-emerald-glow border-emerald-500/25 space-y-4">
              <div className="flex items-center justify-between border-b border-ra-border pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emeraldBrand-primary" />
                  <span className="text-xs font-bold text-ra-text">Ready Dash Preview</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emeraldBrand-primary">
                    Demonstration Data
                  </span>
                </div>
                <span className="text-[11px] text-ra-textMuted">Quality Score: 96.4 / 100</span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-ra-bgSecondary border border-ra-border">
                  <div className="text-[10px] uppercase text-ra-textMuted font-semibold">Revenue</div>
                  <div className="text-lg font-bold text-ra-text mt-1 tabular-nums">$3.12M</div>
                  <div className="text-[11px] text-emeraldBrand-primary font-medium">+18.4% trend</div>
                </div>
                <div className="p-3 rounded-xl bg-ra-bgSecondary border border-ra-border">
                  <div className="text-[10px] uppercase text-ra-textMuted font-semibold">Cleaned Rows</div>
                  <div className="text-lg font-bold text-ra-text mt-1 tabular-nums">10,000</div>
                  <div className="text-[11px] text-ra-textSecondary">0 duplicates left</div>
                </div>
                <div className="p-3 rounded-xl bg-ra-bgSecondary border border-ra-border">
                  <div className="text-[10px] uppercase text-ra-textMuted font-semibold">Pipeline</div>
                  <div className="text-lg font-bold text-emeraldBrand-primary mt-1">7 Stages</div>
                  <div className="text-[11px] text-ra-textSecondary">Verified output</div>
                </div>
              </div>

              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={HERO_PREVIEW_DATA}>
                    <defs>
                      <linearGradient id="heroEmerald" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} stroke={ct.grid} />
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
                    <Area type="monotone" dataKey="revenue" name="Actual ($K)" stroke="#10B981" strokeWidth={2.4} fill="url(#heroEmerald)" />
                    <Area type="monotone" dataKey="forecast" name="Baseline ($K)" stroke="#3B82F6" strokeWidth={1.8} fill="none" strokeDasharray="4 4" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works — 7-Stage Pipeline */}
      <section id="product" className="border-y border-ra-border bg-ra-bgSecondary/60 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-emeraldBrand-primary">
              Autonomous Analytics Lifecycle
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-ra-text">
              From Raw Spreadsheet to Executive Report in 7 Transparent Stages
            </h2>
            <p className="text-sm text-ra-textSecondary">
              Every transformation, statistical test, and visualization is logged and independently reconciled.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {PIPELINE_STEPS.map((s) => (
              <div key={s.step} className="card-surface p-4 flex flex-col justify-between hover:border-emeraldBrand-primary/50">
                <div>
                  <span className="text-[11px] font-mono font-bold text-emeraldBrand-primary">STAGE {s.step}</span>
                  <h3 className="text-sm font-bold text-ra-text mt-1">{s.name}</h3>
                  <p className="text-xs text-ra-textSecondary mt-1 leading-relaxed">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-emeraldBrand-primary">Platform Capabilities</span>
          <h2 className="text-2xl sm:text-3xl font-bold text-ra-text">Built for Analysts, Developers & Decision Makers</h2>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="card-surface p-5 space-y-3 hover:border-emeraldBrand-primary/40">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emeraldBrand-primary flex items-center justify-center border border-emerald-500/25">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-ra-text">{f.title}</h3>
                <p className="text-xs text-ra-textSecondary leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6-Domain Interactive Dashboard Showcase */}
      <section id="solutions" className="border-y border-ra-border bg-ra-bgSecondary/60 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emeraldBrand-primary">
                Dynamic Domain Dashboards
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-ra-text">
                Adapts Automatically to Your Industry Dataset
              </h2>
              <p className="text-xs text-ra-textSecondary">
                Interactive previews below use clearly labelled demonstration data to illustrate domain layouts.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(DEMO_DASHBOARDS) as DemoDomain[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveDomain(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeDomain === key
                      ? 'bg-emeraldBrand-primary text-white'
                      : 'bg-ra-surface border border-ra-border text-ra-textSecondary hover:text-ra-text'
                  }`}
                >
                  {DEMO_DASHBOARDS[key].label}
                </button>
              ))}
            </div>
          </div>

          <div className="card-surface p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ra-border pb-4">
              <div>
                <h3 className="text-base font-bold text-ra-text">{domainData.label} Dashboard</h3>
                <p className="text-xs text-ra-textMuted">{domainData.subtitle}</p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                Sample Demonstration Data
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {domainData.kpis.map((k) => (
                <div key={k.label} className="p-4 rounded-xl bg-ra-bgSecondary border border-ra-border">
                  <div className="text-[11px] font-semibold text-ra-textMuted uppercase">{k.label}</div>
                  <div className="text-xl font-bold text-ra-text mt-1 tabular-nums">{k.value}</div>
                  <div className="text-xs text-emeraldBrand-primary mt-0.5 font-medium">{k.delta}</div>
                </div>
              ))}
            </div>

            <div className="h-64 w-full">
              <div className="text-xs font-semibold text-ra-textSecondary mb-2">{domainData.seriesLabel}</div>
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
                  <Bar dataKey="primary" name="Current" fill={CHART_PALETTE[0]} radius={[6, 6, 0, 0]} />
                  <Bar dataKey="secondary" name="Baseline" fill={CHART_PALETTE[1]} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* Technology Strip */}
      <section id="technology" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="card-surface p-8 grid md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-emeraldBrand-primary uppercase">
              <Bot className="w-4 h-4" /> Multi-Agent Orchestration
            </div>
            <p className="text-xs text-ra-textSecondary leading-relaxed">
              LangGraph-orchestrated pipeline backed by Pandas, NumPy, SciPy, Scikit-learn, and Statsmodels for reproducible calculations.
            </p>
          </div>
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-emeraldBrand-primary uppercase">
              <Wand2 className="w-4 h-4" /> Hardened Enterprise Backend
            </div>
            <p className="text-xs text-ra-textSecondary leading-relaxed">
              FastAPI, SQLAlchemy, Alembic migrations, atomic refresh-token rotation, RBAC, SSRF guards, and formula-safe exports.
            </p>
          </div>
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-emeraldBrand-primary uppercase">
              <UploadCloud className="w-4 h-4" /> Private & Portable
            </div>
            <p className="text-xs text-ra-textSecondary leading-relaxed">
              Runs locally or in Docker Compose with PostgreSQL & Redis. Deterministic analytics work with zero paid API dependency.
            </p>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="card-surface p-10 text-center space-y-5 border-emerald-500/30 shadow-emerald-glow">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-ra-text">
            Your next business insight starts with your data.
          </h2>
          <p className="text-sm text-ra-textSecondary max-w-lg mx-auto">
            Create an isolated workspace in seconds, upload your dataset, and generate interactive dashboards and validated reports.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button type="button" onClick={onGetStarted} className="btn-emerald px-6 py-3 text-sm inline-flex items-center gap-2">
              Create Free Workspace
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="px-6 py-3 rounded-xl border border-ra-border bg-ra-bgSecondary text-sm font-semibold text-ra-text hover:border-emeraldBrand-primary/50"
            >
              Sign In
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-ra-border py-8 text-center text-xs text-ra-textMuted">
        Ready Analyst AI — Midnight Emerald Visual Identity • Autonomous Data Analytics & Business Intelligence
      </footer>
    </div>
  );
};
