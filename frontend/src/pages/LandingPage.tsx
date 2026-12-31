import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowDown,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Filter,
  Menu,
  MessageSquareText,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatedThreeBarLogo, Hero3DDataStage } from '../components/cinematic/Hero3DDataStage';
import { CHART_PALETTE, EDITORIAL_CHART_THEME } from '../lib/theme';

gsap.registerPlugin(ScrollTrigger);

export interface LandingPageProps {
  onSignIn: () => void;
  onGetStarted: () => void;
  onTryAiAnalyst: () => void;
  onRunDataset: () => void;
  onOpenBuilder: () => void;
  onExploreDemo?: () => void;
}

/* --------------------------------------------------------------------------
   CHAPTER DEFINITIONS (Right-side Scroll Progress Rail & Top Nav)
   -------------------------------------------------------------------------- */
const CHAPTERS = [
  { id: 'hero', num: '00', label: 'Overview' },
  { id: 'transform', num: '01', label: 'Transform' },
  { id: 'agents', num: '02', label: '4 Agents' },
  { id: 'dashboards', num: '03', label: 'Ready Dash' },
  { id: 'industries', num: '04', label: 'Industries' },
  { id: 'ai-analyst', num: '05', label: 'AI Analyst' },
  { id: 'brand-reveal', num: '06', label: 'Get Started' },
];

const NAV_LINKS = [
  { id: 'transform', label: 'Transformation' },
  { id: 'agents', label: '4 Agents · 7 Steps' },
  { id: 'dashboards', label: 'Dashboard Studio' },
  { id: 'industries', label: 'Industries' },
  { id: 'ai-analyst', label: 'AI Analyst' },
];

/* --------------------------------------------------------------------------
   4 AI AGENTS EXECUTING ALL 7 ANALYTICAL STAGES
   -------------------------------------------------------------------------- */
const PIPELINE_STAGES = [
  {
    num: '01',
    agent: 'Agent 1 · DataPrepAgent',
    name: 'Data Understanding',
    short: 'Understand',
    input: 'Raw CSV / Excel / SQLite (1,785 rows × 100 cols)',
    action: 'Profiles column schemas, semantic types, keys, dates & business domain.',
    output: 'Domain: Sales & E-Commerce · 14 KPIs mapped',
  },
  {
    num: '02',
    agent: 'Agent 1 · DataPrepAgent',
    name: 'Data Cleaning',
    short: 'Clean',
    input: '1,420 missing cells · 63 exact duplicates · 14 IQR outliers',
    action: 'Deduplicates safely, imputes numeric/categorical nulls, flags outliers.',
    output: 'Original upload preserved · Quality 96.4/100',
  },
  {
    num: '03',
    agent: 'Agent 2 · TransformEDAAgent',
    name: 'Data Transformation',
    short: 'Transform',
    input: 'Mixed date strings & inconsistent channel casing',
    action: 'Standardizes ISO dates, normalizes categories, engineers profit margin.',
    output: '34 deterministic transformations logged',
  },
  {
    num: '04',
    agent: 'Agent 2 · TransformEDAAgent',
    name: 'Exploratory Analysis',
    short: 'EDA',
    input: 'Audited analytical table (zero silent exclusions)',
    action: 'Computes distributions, quartiles, cohort shares & monthly trends.',
    output: '4 key findings & 12-period trend verified',
  },
  {
    num: '05',
    agent: 'Agent 3 · StatsVizAgent',
    name: 'Statistical Analysis',
    short: 'Statistics',
    input: 'Numeric & categorical feature pairs',
    action: 'Runs Pearson/Spearman correlations, ANOVA, t-tests & effect sizes.',
    output: 'Units ↔ Profit r = 0.93 (p < 0.001)',
  },
  {
    num: '06',
    agent: 'Agent 3 · StatsVizAgent',
    name: 'Visualization Engine',
    short: 'Visualize',
    input: 'Semantic column roles & verified statistical drivers',
    action: 'Builds Ready Dash KPIs, slicers, cross-filters & domain charts.',
    output: '9 interactive visuals pinned to Ready Dash',
  },
  {
    num: '07',
    agent: 'Agent 4 · InsightReportAgent',
    name: 'Insight Reporting',
    short: 'Report',
    input: 'Reconciled audit trail & validated visual outputs',
    action: 'Generates executive brief, action plan & validated PDF/Excel exports.',
    output: '10-section Executive PDF & Excel ready',
  },
];

/* --------------------------------------------------------------------------
   INTERACTIVE DASHBOARD SAMPLE DATASET (Working Region + Quarter Filters)
   -------------------------------------------------------------------------- */
type RegionFilter = 'All' | 'North' | 'West' | 'South';
type QuarterFilter = 'All' | 'Q1' | 'Q2';
type MetricKey = 'revenue' | 'profit' | 'orders';
type ChartKind = 'area' | 'bar' | 'line';

interface DashboardRow {
  month: string;
  quarter: 'Q1' | 'Q2';
  region: 'North' | 'West' | 'South';
  revenue: number;
  profit: number;
  orders: number;
}

const SAMPLE_DASHBOARD_ROWS: DashboardRow[] = [
  { month: 'Jan', quarter: 'Q1', region: 'North', revenue: 182, profit: 52, orders: 410 },
  { month: 'Jan', quarter: 'Q1', region: 'West', revenue: 148, profit: 41, orders: 340 },
  { month: 'Jan', quarter: 'Q1', region: 'South', revenue: 96, profit: 25, orders: 230 },
  { month: 'Feb', quarter: 'Q1', region: 'North', revenue: 198, profit: 58, orders: 445 },
  { month: 'Feb', quarter: 'Q1', region: 'West', revenue: 162, profit: 46, orders: 372 },
  { month: 'Feb', quarter: 'Q1', region: 'South', revenue: 108, profit: 29, orders: 258 },
  { month: 'Mar', quarter: 'Q1', region: 'North', revenue: 224, profit: 66, orders: 498 },
  { month: 'Mar', quarter: 'Q1', region: 'West', revenue: 179, profit: 51, orders: 405 },
  { month: 'Mar', quarter: 'Q1', region: 'South', revenue: 121, profit: 34, orders: 284 },
  { month: 'Apr', quarter: 'Q2', region: 'North', revenue: 210, profit: 61, orders: 470 },
  { month: 'Apr', quarter: 'Q2', region: 'West', revenue: 171, profit: 48, orders: 388 },
  { month: 'Apr', quarter: 'Q2', region: 'South', revenue: 118, profit: 31, orders: 276 },
  { month: 'May', quarter: 'Q2', region: 'North', revenue: 248, profit: 75, orders: 540 },
  { month: 'May', quarter: 'Q2', region: 'West', revenue: 198, profit: 59, orders: 448 },
  { month: 'May', quarter: 'Q2', region: 'South', revenue: 142, profit: 40, orders: 326 },
  { month: 'Jun', quarter: 'Q2', region: 'North', revenue: 276, profit: 86, orders: 592 },
  { month: 'Jun', quarter: 'Q2', region: 'West', revenue: 218, profit: 66, orders: 485 },
  { month: 'Jun', quarter: 'Q2', region: 'South', revenue: 158, profit: 45, orders: 355 },
];

/* --------------------------------------------------------------------------
   SIX-DOMAIN PRODUCT SHOWCASE
   -------------------------------------------------------------------------- */
type PreviewDomain = 'ecommerce' | 'hr' | 'railway' | 'healthcare' | 'entertainment' | 'cricket';

const RESULT_DOMAINS: Record<
  PreviewDomain,
  {
    label: string;
    tagline: string;
    kpis: { label: string; value: string; delta: string }[];
    data: { name: string; current: number; prior: number }[];
  }
> = {
  ecommerce: {
    label: 'E-Commerce',
    tagline: 'Category velocity, repeat purchase cohorts & margin attribution',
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
    tagline: 'Workforce retention, attrition risk segments & department satisfaction',
    kpis: [
      { label: 'Active Headcount', value: '1,240', delta: '+4.8%' },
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
    tagline: 'Corridor occupancy, punctuality benchmarks & dynamic fare yield',
    kpis: [
      { label: 'Bookings', value: '20,480', delta: '+10.3%' },
      { label: 'Corridor Revenue', value: '₹5.3Cr', delta: '+10.7%' },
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
    tagline: 'Department throughput, bed utilization & patient wait-time reduction',
    kpis: [
      { label: 'Admissions', value: '3,420', delta: '+3.1%' },
      { label: 'Bed Utilization', value: '84.6%', delta: 'Optimal' },
      { label: 'Avg Wait Time', value: '18 min', delta: '-4 min' },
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
  entertainment: {
    label: 'Entertainment',
    tagline: 'Streaming watch hours, title completion rates & regional box office',
    kpis: [
      { label: 'Active Viewers', value: '482K', delta: '+18.6%' },
      { label: 'Watch Hours', value: '1.94M', delta: '+12.4%' },
      { label: 'Completion Rate', value: '74.8%', delta: '+4.2 pts' },
      { label: 'Avg Rating', value: '4.6 / 5', delta: 'Top 5%' },
    ],
    data: [
      { name: 'Sci-Fi', current: 520, prior: 410 },
      { name: 'Drama', current: 470, prior: 425 },
      { name: 'Thriller', current: 430, prior: 365 },
      { name: 'Comedy', current: 310, prior: 295 },
      { name: 'Docuseries', current: 210, prior: 175 },
    ],
  },
  cricket: {
    label: 'Cricket',
    tagline: 'Phase-wise scoring velocity, strike rate splits & bowling economy',
    kpis: [
      { label: 'Total Runs', value: '14,820', delta: '74 matches' },
      { label: 'Strike Rate', value: '142.6', delta: '+6.4' },
      { label: 'Wickets Taken', value: '892', delta: '12.1 / match' },
      { label: 'Boundary %', value: '61.4%', delta: '+2.3 pts' },
    ],
    data: [
      { name: 'Powerplay', current: 4210, prior: 3920 },
      { name: 'Middle Overs', current: 5890, prior: 5410 },
      { name: 'Death Overs', current: 4720, prior: 4180 },
    ],
  },
};

/* --------------------------------------------------------------------------
   INTERACTIVE AI ANALYST CONVERSATION SAMPLES
   -------------------------------------------------------------------------- */
interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  bullets?: string[];
  chart?: { name: string; val: number }[];
  chartLabel?: string;
}

const AI_PRESETS = [
  {
    id: 'rev',
    q: 'What is driving monthly revenue growth?',
    text: 'Revenue grew +37.7% from Jan to Jun across 242 audited records:',
    bullets: [
      'Laptop (₹13.2M, 37.3%) and Smartphone (₹8.9M) drive 62.4% of total sales.',
      'Units sold strongly correlate with profit (Pearson r = 0.93, p < 0.001).',
      'North region leads growth (+51.6% Jan → Jun) with highest margin.',
    ],
    chartLabel: 'Revenue by Product (₹M)',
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
    text: 'Full reconciliation completed with zero silent row drops:',
    bullets: [
      '63 exact duplicate rows removed and logged in the audit trail.',
      '14 IQR revenue outliers retained & flagged for finance review.',
      'Missing numeric cells median-imputed; original upload preserved intact.',
    ],
    chartLabel: 'Record Audit Breakdown (%)',
    chart: [
      { name: 'Valid', val: 94.2 },
      { name: 'Imputed', val: 3.1 },
      { name: 'Flagged', val: 1.9 },
      { name: 'Dupes', val: 0.8 },
    ],
  },
  {
    id: 'profit',
    q: 'How can we maximize profit next quarter?',
    text: 'Three high-impact actions backed by ANOVA & margin analysis:',
    bullets: [
      'Bundle Monitors with Laptops in North & West to lift AOV by 11–14%.',
      'Standardize channel casing ("online" → "Online") to unify attribution.',
      'Reallocate ad spend from lowest-margin SKUs to top 3 performers.',
    ],
    chartLabel: 'Profit Share by Region (%)',
    chart: [
      { name: 'North', val: 42 },
      { name: 'West', val: 31 },
      { name: 'South', val: 18 },
      { name: 'East', val: 9 },
    ],
  },
  {
    id: 'exec',
    q: 'Summarize this dataset in 3 executive points.',
    text: 'Executive Brief — Sales & E-Commerce (Quality 96.4/100):',
    bullets: [
      'Strong upward trajectory: Jun closed at ₹652K (+53% vs. Jan baseline).',
      'Healthy 29.1% blended net margin across all three operating regions.',
      'Ready Dash studio & validated 10-page PDF report ready for leadership.',
    ],
    chartLabel: 'Monthly Revenue Trajectory ($K)',
    chart: [
      { name: 'Jan', val: 426 },
      { name: 'Mar', val: 524 },
      { name: 'May', val: 588 },
      { name: 'Jun', val: 652 },
    ],
  },
];

/* --------------------------------------------------------------------------
   ANIMATED NUMBER HELPER (GSAP Tweened KPI Counter)
   -------------------------------------------------------------------------- */
const AnimatedMetric: React.FC<{
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
}> = ({ value, prefix = '', suffix = '', decimals = 0 }) => {
  const [display, setDisplay] = useState(value);
  const numRef = useRef({ val: value });

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      numRef.current.val = value;
      setDisplay(value);
      return;
    }
    const tween = gsap.to(numRef.current, {
      val: value,
      duration: 0.65,
      ease: 'power2.out',
      onUpdate: () => setDisplay(numRef.current.val),
    });
    return () => {
      tween.kill();
    };
  }, [value]);

  const formatted =
    decimals > 0 ? display.toFixed(decimals) : Math.round(display).toLocaleString();

  return (
    <span className="tabular-nums">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

/* ==========================================================================
   OFFICIAL READY ANALYST AI HOMEPAGE
   ========================================================================== */
export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  onGetStarted,
  onTryAiAnalyst,
  onRunDataset,
  onOpenBuilder,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const domainCardRef = useRef<HTMLDivElement>(null);
  const agentPulseRef = useRef<HTMLDivElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Navigation & scroll state
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeChapter, setActiveChapter] = useState(0);
  const [scrollPct, setScrollPct] = useState(0);

  // Section 01: Data Transformation Scrubber
  const [transformProgress, setTransformProgress] = useState(100);
  const [isTransforming, setIsTransforming] = useState(false);

  // Section 02: 7 Agents Sequential Auto-Journey
  const [activeAgentIdx, setActiveAgentIdx] = useState(0);
  const [agentsAutoPlay, setAgentsAutoPlay] = useState(true);

  // Section 03: Interactive Dashboard Preview
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('All');
  const [quarterFilter, setQuarterFilter] = useState<QuarterFilter>('All');
  const [studioMetric, setStudioMetric] = useState<MetricKey>('revenue');
  const [studioChart, setStudioChart] = useState<ChartKind>('area');

  // Section 04: 6-Domain Showcase
  const [activeDomain, setActiveDomain] = useState<PreviewDomain>('ecommerce');

  // Section 05: Interactive AI Analyst Conversation
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-u',
      role: 'user',
      text: AI_PRESETS[0].q,
    },
    {
      id: 'welcome-a',
      role: 'assistant',
      text: AI_PRESETS[0].text,
      bullets: AI_PRESETS[0].bullets,
      chart: AI_PRESETS[0].chart,
      chartLabel: AI_PRESETS[0].chartLabel,
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const ct = EDITORIAL_CHART_THEME;
  const domainData = RESULT_DOMAINS[activeDomain];

  /* ------------------------------------------------------------------------
     COMPUTED DASHBOARD METRICS (Real Dynamic Filtering)
     ------------------------------------------------------------------------ */
  const filteredDashboard = useMemo(() => {
    const rows = SAMPLE_DASHBOARD_ROWS.filter(
      (r) =>
        (regionFilter === 'All' || r.region === regionFilter) &&
        (quarterFilter === 'All' || r.quarter === quarterFilter)
    );

    const totalRevenue = rows.reduce((acc, r) => acc + r.revenue, 0);
    const totalProfit = rows.reduce((acc, r) => acc + r.profit, 0);
    const totalOrders = rows.reduce((acc, r) => acc + r.orders, 0);
    const marginPct = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    const monthOrder = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
    const byMonth = monthOrder
      .map((m) => {
        const subset = rows.filter((r) => r.month === m);
        if (subset.length === 0) return null;
        return {
          month: m,
          revenue: subset.reduce((s, x) => s + x.revenue, 0),
          profit: subset.reduce((s, x) => s + x.profit, 0),
          orders: subset.reduce((s, x) => s + x.orders, 0),
        };
      })
      .filter(Boolean) as { month: string; revenue: number; profit: number; orders: number }[];

    const regions: ('North' | 'West' | 'South')[] = ['North', 'West', 'South'];
    const byRegion = regions.map((reg) => {
      const subset = rows.filter((r) => r.region === reg);
      return {
        region: reg,
        revenue: subset.reduce((s, x) => s + x.revenue, 0),
        profit: subset.reduce((s, x) => s + x.profit, 0),
        orders: subset.reduce((s, x) => s + x.orders, 0),
      };
    });

    return {
      totalRevenue,
      totalProfit,
      totalOrders,
      marginPct,
      byMonth,
      byRegion,
      recordCount: rows.length * 14,
    };
  }, [regionFilter, quarterFilter]);

  /* ------------------------------------------------------------------------
     GSAP + SCROLLTRIGGER MASTER CHOREOGRAPHY
     ------------------------------------------------------------------------ */
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!rootRef.current) return;

    const ctx = gsap.context(() => {
      if (!reduced) {
        gsap.from('.cp-hero-line', {
          yPercent: 115,
          opacity: 0,
          duration: 0.92,
          stagger: 0.12,
          ease: 'power4.out',
          delay: 0.15,
          clearProps: 'transform,opacity',
        });

        gsap.from('.cp-hero-stagger', {
          y: 24,
          opacity: 0,
          duration: 0.8,
          stagger: 0.08,
          delay: 0.35,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });

        gsap.to('.cp-watermark-parallax', {
          xPercent: -6,
          yPercent: 18,
          ease: 'none',
          scrollTrigger: {
            trigger: '#hero',
            start: 'top top',
            end: 'bottom top',
            scrub: 0.8,
          },
        });

        gsap.utils.toArray<HTMLElement>('.cp-reveal').forEach((el) => {
          gsap.from(el, {
            y: 34,
            opacity: 0,
            duration: 0.78,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: el,
              start: 'top 86%',
              once: true,
            },
          });
        });

        gsap.from('.cp-brand-reveal-item', {
          y: 40,
          opacity: 0,
          duration: 0.9,
          stagger: 0.14,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '#brand-reveal',
            start: 'top 78%',
            once: true,
          },
        });
      }

      CHAPTERS.forEach((ch, idx) => {
        const el = document.getElementById(ch.id);
        if (!el) return;
        ScrollTrigger.create({
          trigger: el,
          start: 'top 52%',
          end: 'bottom 48%',
          onEnter: () => setActiveChapter(idx),
          onEnterBack: () => setActiveChapter(idx),
        });
      });

      ScrollTrigger.create({
        trigger: rootRef.current,
        start: 'top top',
        end: 'bottom bottom',
        onUpdate: (self) => setScrollPct(Math.round(self.progress * 100)),
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  /* ------------------------------------------------------------------------
     SEQUENTIAL 7-AGENT AUTO-JOURNEY TIMER + MOVING INDICATOR
     ------------------------------------------------------------------------ */
  useEffect(() => {
    if (!agentsAutoPlay) return;
    const timer = window.setInterval(() => {
      setActiveAgentIdx((prev) => (prev + 1) % PIPELINE_STAGES.length);
    }, 2900);
    return () => window.clearInterval(timer);
  }, [agentsAutoPlay]);

  useEffect(() => {
    if (!agentPulseRef.current) return;
    gsap.fromTo(
      agentPulseRef.current,
      { scale: 1.35, opacity: 0.7 },
      { scale: 1, opacity: 1, duration: 0.45, ease: 'power2.out' }
    );
  }, [activeAgentIdx]);

  /* ------------------------------------------------------------------------
     SMOOTH DOMAIN TRANSITION ANIMATION
     ------------------------------------------------------------------------ */
  const handleSelectDomain = (d: PreviewDomain) => {
    if (d === activeDomain) return;
    setActiveDomain(d);
    if (domainCardRef.current) {
      gsap.fromTo(
        domainCardRef.current,
        { opacity: 0.55, y: 12 },
        { opacity: 1, y: 0, duration: 0.42, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    }
  };

  /* ------------------------------------------------------------------------
     ANIMATED DATA TRANSFORMATION RUNNER
     ------------------------------------------------------------------------ */
  const runTransformationAnimation = () => {
    if (isTransforming) return;
    setIsTransforming(true);
    const proxy = { p: 0 };
    setTransformProgress(0);
    gsap.to(proxy, {
      p: 100,
      duration: 2.1,
      ease: 'power2.inOut',
      onUpdate: () => setTransformProgress(Math.round(proxy.p)),
      onComplete: () => setIsTransforming(false),
    });
  };

  const transformStage: 'raw' | 'cleaning' | 'clean' =
    transformProgress < 35 ? 'raw' : transformProgress < 80 ? 'cleaning' : 'clean';
  const liveQualityScore = +(71.4 + (transformProgress / 100) * 25.0).toFixed(1);

  /* ------------------------------------------------------------------------
     INTERACTIVE AI ANALYST CONVERSATION HANDLER
     ------------------------------------------------------------------------ */
  const askAiQuestion = (questionText: string, presetId?: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || isThinking) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev.slice(-4), userMsg]);
    setChatInput('');
    setIsThinking(true);

    window.setTimeout(() => {
      const lower = trimmed.toLowerCase();
      const matched =
        AI_PRESETS.find((p) => p.id === presetId) ||
        AI_PRESETS.find(
          (p) => (lower.includes('profit') || lower.includes('margin')) && p.id === 'profit'
        ) ||
        AI_PRESETS.find(
          (p) =>
            (lower.includes('anom') ||
              lower.includes('outlier') ||
              lower.includes('quality') ||
              lower.includes('missing')) &&
            p.id === 'anom'
        ) ||
        AI_PRESETS.find(
          (p) =>
            (lower.includes('summary') || lower.includes('brief') || lower.includes('exec')) &&
            p.id === 'exec'
        ) ||
        AI_PRESETS[0];

      const reply: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: matched.text,
        bullets: matched.bullets,
        chart: matched.chart,
        chartLabel: matched.chartLabel,
      };
      setMessages((prev) => [...prev, reply]);
      setIsThinking(false);
    }, 450);
  };

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, isThinking]);

  const scrollToChapter = (id: string) => {
    setMobileNavOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const metricMeta: Record<MetricKey, { label: string; color: string }> = {
    revenue: { label: 'Revenue ($K)', color: '#174B3A' },
    profit: { label: 'Net Profit ($K)', color: '#C58B35' },
    orders: { label: 'Order Volume', color: '#2E8060' },
  };

  return (
    <div ref={rootRef} className="min-h-screen bg-[#F5F2EA] text-[#25352D] overflow-x-hidden relative">
      {/* Top Scroll Progress Hairline */}
      <div className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-transparent pointer-events-none">
        <div
          className="h-full bg-gradient-to-r from-[#2E8060] via-[#174B3A] to-[#D8A76A] transition-[width] duration-100"
          style={{ width: `${scrollPct}%` }}
        />
      </div>

      {/* Right-side Floating Chapter Navigation Rail (Desktop 1280+) */}
      <nav
        aria-label="Story Chapters"
        className="hidden xl:flex fixed right-3 top-1/2 -translate-y-1/2 z-30 flex-col items-end gap-2.5"
      >
        {CHAPTERS.map((ch, idx) => {
          const isActive = activeChapter === idx;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => scrollToChapter(ch.id)}
              className="group flex items-center gap-2 py-0.5 focus:outline-none"
              title={`${ch.num} ${ch.label}`}
            >
              <span className="pointer-events-none text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#174B3A] text-white opacity-0 group-hover:opacity-100 transition-opacity shadow-sm">
                {ch.num} {ch.label}
              </span>
              <span
                className={`block rounded-full transition-all ${
                  isActive
                    ? 'w-2.5 h-6 bg-[#174B3A] ring-2 ring-[#C7D8C5]'
                    : 'w-2 h-2 bg-[#87938A]/70 group-hover:bg-[#174B3A]'
                }`}
              />
            </button>
          );
        })}
      </nav>

      {/* Official Sticky Navigation Header */}
      <header className="sticky top-0 z-40 border-b border-[#D9E1DA] bg-[#F5F2EA]/95 backdrop-blur-md">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => scrollToChapter('hero')}
            className="flex items-center gap-3 min-w-0 text-left focus:outline-none"
          >
            <div className="w-9 h-9 rounded-lg overflow-hidden bg-white border border-[#D9E1DA] p-0.5 shadow-sm shrink-0">
              <img src="/logo.jpg" alt="Ready Analyst AI" className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[#25352D] leading-tight truncate">
                Ready Analyst <span className="text-[#174B3A]">AI</span>
              </div>
              <div className="text-[10.5px] font-medium text-[#5B6A62] truncate">
                From Raw Data to Real Intelligence
              </div>
            </div>
          </button>

          {/* Desktop Section Navigation */}
          <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-1">
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToChapter(link.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#48574E] hover:text-[#174B3A] hover:bg-[#E3EAE3]/70 transition-colors"
              >
                {link.label}
              </button>
            ))}
          </nav>

          {/* Desktop & Mobile Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="hidden sm:inline-flex px-3 py-1.5 rounded-lg text-xs font-semibold text-[#35483D] hover:text-[#174B3A] whitespace-nowrap"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="btn-forest px-3.5 sm:px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition-transform hover:-translate-y-0.5"
            >
              <span>Get Started</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
              className="lg:hidden p-2 rounded-lg border border-[#D9E1DA] bg-white text-[#25352D] hover:bg-[#E3EAE3]"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Responsive Drawer */}
        {mobileNavOpen && (
          <div className="lg:hidden border-t border-[#D9E1DA] bg-[#F5F2EA] px-4 py-4 space-y-2 shadow-editorial">
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToChapter(link.id)}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#25352D] hover:bg-[#E3EAE3] transition-colors"
              >
                {link.label}
              </button>
            ))}
            <div className="pt-2 border-t border-[#D9E1DA] flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onSignIn();
                }}
                className="flex-1 px-4 py-2.5 rounded-lg border border-[#D9E1DA] bg-white text-xs font-semibold text-[#25352D]"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onRunDataset();
                }}
                className="flex-1 btn-forest px-4 py-2.5 text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Data
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ====================================================================
          00 — CINEMATIC HERO (#F5F2EA -> #EDEBE9)
         ==================================================================== */}
      <section
        id="hero"
        className="relative min-h-[calc(100vh-4rem)] flex flex-col justify-center bg-gradient-to-b from-[#F5F2EA] to-[#EDEBE9] overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="cp-watermark-parallax cine-watermark pointer-events-none select-none absolute top-2 left-1/2 -translate-x-1/2 w-full text-center text-[#174B3A]/[0.045] whitespace-nowrap"
        >
          READY ANALYST AI
        </div>

        <div className="relative z-10 max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-10 py-10 lg:py-16">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-5 space-y-6">
              {/* Opening Animated 3-Bar Logo + Brand Pill */}
              <div className="cp-hero-stagger flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-white border border-[#D9E1DA] shadow-editorial flex items-center justify-center p-1.5 shrink-0">
                  <AnimatedThreeBarLogo size={36} animateOnMount />
                </div>
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#C7D8C5]/70 border border-[#A6B49B]/60 text-[#174B3A] text-[10.5px] font-bold uppercase tracking-[0.14em]">
                    Modern Editorial Intelligence
                  </div>
                  <div className="text-xs font-medium text-[#5B6A62] mt-1">
                    4 AI Agents · 7 Analytical Stages & Ready Dash BI
                  </div>
                </div>
              </div>

              {/* Masked Line-by-Line Editorial Display Reveal */}
              <h1 className="font-serifDisplay text-[clamp(2.45rem,4.05vw,4.2rem)] leading-[0.98] tracking-[-0.025em] text-[#25352D]">
                <span className="block overflow-y-hidden pr-3">
                  <span className="cp-hero-line block">FROM RAW DATA</span>
                </span>
                <span className="block overflow-y-hidden pr-3">
                  <span className="cp-hero-line block italic text-[#174B3A]">TO REAL</span>
                </span>
                <span className="block overflow-y-hidden pr-3">
                  <span className="cp-hero-line block italic text-[#174B3A]">INTELLIGENCE.</span>
                </span>
              </h1>

              <p className="cp-hero-stagger text-[15.5px] leading-[1.68] text-[#48574E] max-w-md">
                Upload raw spreadsheets or databases. Watch autonomous AI clean every anomaly, run statistical
                proofs, and build interactive boardroom dashboards in seconds.
              </p>

              <div className="cp-hero-stagger flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="btn-forest px-6 py-3.5 text-sm inline-flex items-center gap-2 shadow-editorial transition-transform hover:-translate-y-0.5"
                >
                  Explore Platform
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToChapter('transform')}
                  className="px-5 py-3.5 rounded-lg border border-[#C8D4CA] bg-white hover:border-[#174B3A] text-sm font-semibold text-[#25352D] inline-flex items-center gap-2 transition-all hover:-translate-y-0.5"
                >
                  See How It Works
                  <ArrowDown className="w-4 h-4 text-[#174B3A]" />
                </button>
              </div>
            </div>

            <div className="cp-hero-stagger lg:col-span-7">
              <Hero3DDataStage />
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          01 — LIVE DATA TRANSFORMATION (#252923 Charcoal)
         ==================================================================== */}
      <section
        id="transform"
        className="min-h-[86vh] flex flex-col justify-center bg-[#252923] text-[#F5F2EA] py-20 lg:py-28"
      >
        <div className="max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="cp-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D8A76A]">
                01 — Data Transformation
              </div>
              <h2 className="cine-section-display text-[#F5F2EA]">
                Watch messy rows become
                <br />
                <span className="italic text-[#C7D8C5]">audited intelligence.</span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={runTransformationAnimation}
                disabled={isTransforming}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D8A76A] text-[#252923] text-xs font-bold hover:bg-[#E4B87E] transition-all hover:-translate-y-0.5 disabled:opacity-60"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {isTransforming ? 'Transforming...' : 'Animate Transformation'}
              </button>
              <button
                type="button"
                onClick={() => setTransformProgress(0)}
                className={`ra-pill-dark px-3.5 py-2 text-xs ${transformStage === 'raw' ? 'ra-pill-dark-selected' : ''}`}
              >
                Before · Raw
              </button>
              <button
                type="button"
                onClick={() => setTransformProgress(55)}
                className={`ra-pill-dark px-3.5 py-2 text-xs ${transformStage === 'cleaning' ? 'ra-pill-dark-selected' : ''}`}
              >
                Cleaning
              </button>
              <button
                type="button"
                onClick={() => setTransformProgress(100)}
                className={`ra-pill-dark px-3.5 py-2 text-xs ${transformStage === 'clean' ? 'ra-pill-dark-selected' : ''}`}
              >
                After · Clean
              </button>
            </div>
          </div>

          <div className="cp-reveal rounded-2xl bg-[#F5F2EA] text-[#25352D] p-5 sm:p-8 shadow-editorial-lg space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#D9E1DA]">
              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-[#174B3A] uppercase tracking-wider font-mono">
                    Pipeline Stage:{' '}
                    {transformStage === 'raw'
                      ? 'Raw Upload (3 Issues)'
                      : transformStage === 'cleaning'
                        ? 'Imputing & Standardizing'
                        : 'Reconciled & Verified'}
                  </span>
                  <span className="font-mono text-[#48574E]">{transformProgress}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={transformProgress}
                  aria-label="Data transformation progress"
                  onChange={(e) => setTransformProgress(Number(e.target.value))}
                  className="w-full accent-[#174B3A] cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="px-4 py-2 rounded-xl bg-white border border-[#D9E1DA] text-right">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#5B6A62]">
                    Quality Score
                  </div>
                  <div className="font-display text-xl font-bold text-[#174B3A] tabular-nums">
                    {liveQualityScore} / 100
                  </div>
                </div>
                <div className="px-4 py-2 rounded-xl bg-[#E3EAE3] border border-[#C7D8C5] text-right">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#48574E]">
                    Reconciliation
                  </div>
                  <div className="font-display text-sm font-bold text-[#25352D] tabular-nums">
                    {transformStage === 'clean' ? '243 → 1 dupe → 242 clean' : '243 raw rows'}
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left font-mono border-collapse min-w-[560px]">
                <thead>
                  <tr className="border-b border-[#D9E1DA] text-[#5B6A62]">
                    <th className="py-2.5 pr-4">order_date</th>
                    <th className="py-2.5 pr-4">sales_channel</th>
                    <th className="py-2.5 pr-4">revenue_inr</th>
                    <th className="py-2.5 pr-4">profit_margin</th>
                    <th className="py-2.5">audit_log</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9E1DA]/70">
                  <tr className="transition-colors duration-300">
                    <td className="py-3 pr-4 font-semibold">
                      {transformStage === 'raw' ? (
                        <span className="px-1.5 py-0.5 rounded bg-[#D8A76A]/25 text-[#7A5218]">2025/01/10</span>
                      ) : (
                        <span className="text-[#174B3A]">2025-01-10</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {transformStage === 'raw' ? (
                        <span className="px-1.5 py-0.5 rounded bg-[#D8A76A]/25 text-[#7A5218]">&quot;online &quot;</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-[#C7D8C5]/70 text-[#174B3A] font-bold">Online</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 tabular-nums">
                      {transformStage === 'raw' ? '120,000' : '120,000.00'}
                    </td>
                    <td className="py-3 pr-4 tabular-nums text-[#2E8060]">
                      {transformStage === 'clean' ? '29.4%' : '—'}
                    </td>
                    <td className="py-3">
                      {transformStage === 'raw'
                        ? 'inconsistent date & casing'
                        : transformStage === 'cleaning'
                          ? 'normalizing ISO date + trim...'
                          : 'standardized & feature engineered'}
                    </td>
                  </tr>

                  <tr className="transition-colors duration-300">
                    <td className="py-3 pr-4">2025-01-14</td>
                    <td className="py-3 pr-4">Online</td>
                    <td className="py-3 pr-4 tabular-nums">
                      {transformStage === 'raw' ? (
                        <span className="px-1.5 py-0.5 rounded bg-[#C65C55]/15 text-[#8C2F2A] font-bold">NULL</span>
                      ) : transformStage === 'cleaning' ? (
                        <span className="px-1.5 py-0.5 rounded bg-[#D8A76A]/25 text-[#7A5218]">imputing median...</span>
                      ) : (
                        <span className="font-bold text-[#174B3A]">104,000.00</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 tabular-nums text-[#2E8060]">
                      {transformStage === 'clean' ? '28.1%' : '—'}
                    </td>
                    <td className="py-3">
                      {transformStage === 'raw'
                        ? 'missing numeric value'
                        : transformStage === 'cleaning'
                          ? 'computing column median'
                          : 'median imputed (flagged in audit)'}
                    </td>
                  </tr>

                  <tr
                    className={`transition-all duration-500 ${
                      transformStage === 'clean' ? 'opacity-45 line-through bg-[#E3EAE3]/50' : 'bg-[#C65C55]/10'
                    }`}
                  >
                    <td className="py-3 pr-4">2025-02-05</td>
                    <td className="py-3 pr-4">Retail</td>
                    <td className="py-3 pr-4 tabular-nums">88,000.00</td>
                    <td className="py-3 pr-4 tabular-nums">26.5%</td>
                    <td className="py-3 font-semibold text-[#8C2F2A]">
                      {transformStage === 'clean'
                        ? 'exact duplicate removed (logged)'
                        : 'duplicate row detected'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          02 — 4 AI AGENTS EXECUTING ALL 7 STAGES (#F5F2EA Warm Ivory)
         ==================================================================== */}
      <section
        id="agents"
        className="min-h-[86vh] flex flex-col justify-center bg-[#F5F2EA] py-20 lg:py-28 border-b border-[#D9E1DA]"
      >
        <div className="max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
          <div className="cp-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#174B3A]">
                02 — The AI Engine · 4 Agents · 7 Steps
              </div>
              <h2 className="cine-section-display text-[#25352D]">
                Four AI agents.
                <br />
                <span className="italic text-[#174B3A]">Seven complete stages.</span>
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAgentsAutoPlay((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D9E1DA] bg-white hover:border-[#174B3A] text-xs font-semibold text-[#25352D] transition-colors"
              >
                {agentsAutoPlay ? (
                  <Pause className="w-3.5 h-3.5 text-[#174B3A]" />
                ) : (
                  <Play className="w-3.5 h-3.5 text-[#174B3A]" />
                )}
                {agentsAutoPlay ? 'Pause Journey' : 'Resume Journey'}
              </button>
              <span className="text-xs font-mono text-[#5B6A62] px-3 py-2 rounded-lg bg-[#E3EAE3]">
                Step {activeAgentIdx + 1} / {PIPELINE_STAGES.length}
              </span>
            </div>
          </div>

          <div className="cp-reveal space-y-6">
            <div className="relative pt-4 pb-2">
              <div className="hidden md:block absolute top-[26px] left-[4%] right-[4%] h-1 rounded-full bg-[#D9E1DA]" />
              <div
                className="hidden md:block absolute top-[26px] left-[4%] h-1 rounded-full bg-gradient-to-r from-[#4D8B72] to-[#174B3A] transition-all duration-500 ease-out"
                style={{ width: `${(activeAgentIdx / (PIPELINE_STAGES.length - 1)) * 92}%` }}
              />
              <div
                ref={agentPulseRef}
                aria-hidden="true"
                className="hidden md:flex items-center justify-center absolute top-[18px] w-5 h-5 rounded-full bg-[#D8A76A] ring-4 ring-[#174B3A]/20 shadow-md transition-all duration-500 ease-out pointer-events-none"
                style={{
                  left: `calc(${4 + (activeAgentIdx / (PIPELINE_STAGES.length - 1)) * 92}% - 10px)`,
                }}
              >
                <span className="w-2 h-2 rounded-full bg-[#174B3A]" />
              </div>

              <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5 pt-5">
                {PIPELINE_STAGES.map((a, idx) => {
                  const active = activeAgentIdx === idx;
                  const done = idx < activeAgentIdx;
                  return (
                    <button
                      key={a.num}
                      type="button"
                      onClick={() => {
                        setActiveAgentIdx(idx);
                        setAgentsAutoPlay(false);
                      }}
                      className={`text-left p-3.5 rounded-xl border transition-all duration-300 ${
                        active
                          ? 'bg-[#174B3A] border-[#174B3A] text-white shadow-editorial -translate-y-1'
                          : done
                            ? 'bg-[#E3EAE3] border-[#A6B49B] text-[#25352D] hover:border-[#174B3A]'
                            : 'bg-white border-[#D9E1DA] text-[#25352D] hover:border-[#2E8060]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`font-serifDisplay text-xl ${active ? 'text-[#D8A76A]' : 'text-[#174B3A]'}`}>
                          {a.num}
                        </span>
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${
                            active ? 'text-[#C7D8C5]' : done ? 'text-[#26845A]' : 'text-[#C8D4CA]'
                          }`}
                        />
                      </div>
                      <div className="mt-1 font-display text-xs font-bold leading-snug">{a.short}</div>
                      <div
                        className={`mt-1 text-[10px] font-mono truncate ${
                          active ? 'text-[#C7D8C5]' : 'text-[#5B6A62]'
                        }`}
                      >
                        {a.agent.split(' · ')[0]}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl bg-[#174B3A] text-white p-6 sm:p-8 shadow-editorial-lg grid lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 space-y-2">
                <div className="font-mono text-xs uppercase tracking-[0.18em] text-[#D8A76A]">
                  Step {PIPELINE_STAGES[activeAgentIdx].num} / 07 · {PIPELINE_STAGES[activeAgentIdx].agent}
                </div>
                <h3 className="font-serifDisplay text-3xl sm:text-4xl text-white">
                  {PIPELINE_STAGES[activeAgentIdx].name}
                </h3>
                <p className="text-sm leading-relaxed text-[#E3EAE3]">{PIPELINE_STAGES[activeAgentIdx].action}</p>
              </div>

              <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-white/10 border border-white/15 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#C7D8C5]">Stage Input</div>
                  <div className="text-xs sm:text-sm font-medium text-white">
                    {PIPELINE_STAGES[activeAgentIdx].input}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-[#252923]/60 border border-[#D8A76A]/40 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#D8A76A]">Verified Output</div>
                  <div className="text-xs sm:text-sm font-semibold text-white">
                    {PIPELINE_STAGES[activeAgentIdx].output}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          03 — INTERACTIVE DASHBOARD STUDIO SHOWCASE (#EDEBE9 Warm Canvas)
         ==================================================================== */}
      <section
        id="dashboards"
        className="min-h-[86vh] flex flex-col justify-center bg-[#EDEBE9] py-20 lg:py-28 border-b border-[#D9E1DA]"
      >
        <div className="max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
          <div className="cp-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#174B3A]">
                03 — Ready Dash Studio
              </div>
              <h2 className="cine-section-display text-[#25352D]">
                Slice, filter and
                <br />
                <span className="italic text-[#174B3A]">see KPIs react live.</span>
              </h2>
            </div>

            <button
              type="button"
              onClick={onOpenBuilder}
              className="btn-forest px-5 py-2.5 text-xs inline-flex items-center gap-1.5 self-start lg:self-auto transition-transform hover:-translate-y-0.5"
            >
              Launch Full Dashboard Studio <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="cp-reveal rounded-2xl bg-white border border-[#D9E1DA] shadow-editorial-lg overflow-hidden">
            <div className="px-4 sm:px-5 py-4 bg-[#174B3A] text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#C7D8C5] mr-1">
                  <Filter className="w-3.5 h-3.5 text-[#D8A76A]" /> Region:
                </span>
                {(['All', 'North', 'West', 'South'] as RegionFilter[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRegionFilter(r)}
                    className={`ra-pill-dark px-3 py-1 text-xs ${regionFilter === r ? 'ra-pill-dark-selected' : ''}`}
                  >
                    {r}
                  </button>
                ))}

                <span className="text-white/25 mx-1 hidden sm:inline">|</span>
                {(['All', 'Q1', 'Q2'] as QuarterFilter[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuarterFilter(q)}
                    className={`ra-pill-dark px-3 py-1 text-xs ${quarterFilter === q ? 'ra-pill-dark-selected' : ''}`}
                  >
                    {q === 'All' ? 'All Quarters' : q}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['revenue', 'profit', 'orders'] as MetricKey[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setStudioMetric(m)}
                    className={`ra-pill-dark px-2.5 py-1 text-xs capitalize ${studioMetric === m ? 'ra-pill-dark-selected' : ''}`}
                  >
                    {m}
                  </button>
                ))}
                <span className="text-white/25 mx-0.5 hidden sm:inline">|</span>
                {(['area', 'bar', 'line'] as ChartKind[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setStudioChart(c)}
                    className={`ra-pill-dark px-2.5 py-1 text-xs capitalize ${studioChart === c ? 'ra-pill-dark-selected' : ''}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 sm:p-8 space-y-6 bg-[#FDFDFC]">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] transition-transform hover:-translate-y-0.5">
                  <div className="ra-meta">Filtered Revenue</div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-[#25352D] mt-1">
                    <AnimatedMetric value={filteredDashboard.totalRevenue} prefix="$" suffix="K" />
                  </div>
                  <div className="text-xs font-medium text-[#2E8060] mt-0.5">
                    {filteredDashboard.recordCount} audited records
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] transition-transform hover:-translate-y-0.5">
                  <div className="ra-meta">Net Profit</div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-[#174B3A] mt-1">
                    <AnimatedMetric value={filteredDashboard.totalProfit} prefix="$" suffix="K" />
                  </div>
                  <div className="text-xs font-medium text-[#5B6A62] mt-0.5">
                    Region: {regionFilter} · {quarterFilter}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] transition-transform hover:-translate-y-0.5">
                  <div className="ra-meta">Profit Margin</div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-[#25352D] mt-1">
                    <AnimatedMetric value={filteredDashboard.marginPct} suffix="%" decimals={1} />
                  </div>
                  <div className="text-xs font-medium text-[#2E8060] mt-0.5">Target benchmark ≥ 25%</div>
                </div>

                <div className="p-4 rounded-xl bg-[#F5F2EA] border border-[#D9E1DA] transition-transform hover:-translate-y-0.5">
                  <div className="ra-meta">Total Orders</div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-[#25352D] mt-1">
                    <AnimatedMetric value={filteredDashboard.totalOrders} />
                  </div>
                  <div className="text-xs font-medium text-[#5B6A62] mt-0.5">Synchronized slicer state</div>
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 p-4 rounded-xl border border-[#D9E1DA] bg-white space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-display text-sm font-bold text-[#25352D]">
                      <BarChart3 className="w-4 h-4 text-[#174B3A]" />
                      Monthly Trend · {metricMeta[studioMetric].label}
                    </div>
                    <span className="text-[11px] font-mono text-[#5B6A62]">Sample Demo Data</span>
                  </div>
                  <div className="h-60 w-full">
                    <ResponsiveContainer
                      key={`${studioChart}-${studioMetric}-${regionFilter}-${quarterFilter}`}
                      width="100%"
                      height="100%"
                    >
                      {studioChart === 'bar' ? (
                        <BarChart data={filteredDashboard.byMonth} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
                          <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                          <Tooltip />
                          <Bar dataKey={studioMetric} fill={metricMeta[studioMetric].color} radius={[5, 5, 0, 0]} />
                        </BarChart>
                      ) : studioChart === 'line' ? (
                        <LineChart data={filteredDashboard.byMonth} margin={{ top: 10, right: 18, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
                          <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey={studioMetric}
                            stroke={metricMeta[studioMetric].color}
                            strokeWidth={2.8}
                            dot={{ r: 4, fill: metricMeta[studioMetric].color }}
                          />
                        </LineChart>
                      ) : (
                        <AreaChart data={filteredDashboard.byMonth} margin={{ top: 10, right: 18, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: ct.tick }} />
                          <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                          <Tooltip />
                          <Area
                            type="monotone"
                            dataKey={studioMetric}
                            stroke={metricMeta[studioMetric].color}
                            strokeWidth={2.4}
                            fill={studioMetric === 'profit' ? '#D8A76A' : '#C7D8C5'}
                            fillOpacity={0.5}
                          />
                        </AreaChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-4 p-4 rounded-xl border border-[#D9E1DA] bg-white space-y-3">
                  <div className="font-display text-sm font-bold text-[#25352D]">
                    Regional Mix · {metricMeta[studioMetric].label}
                  </div>
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={filteredDashboard.byRegion} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                        <XAxis dataKey="region" tick={{ fontSize: 11, fill: ct.tick }} />
                        <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                        <Tooltip />
                        <Bar dataKey={studioMetric} fill="#2E8060" radius={[5, 5, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          04 — 6-DOMAIN PRODUCT SHOWCASE (#174B3A Forest Green)
         ==================================================================== */}
      <section
        id="industries"
        className="min-h-[86vh] flex flex-col justify-center bg-[#174B3A] text-[#F5F2EA] py-20 lg:py-28"
      >
        <div className="max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
          <div className="cp-reveal flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#D8A76A]">
                04 — Multi-Industry Intelligence
              </div>
              <h2 className="cine-section-display text-white">
                One engine.
                <br />
                <span className="italic text-[#C7D8C5]">Six specialized domains.</span>
              </h2>
            </div>

            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Analytics Industry Domains">
              {(Object.keys(RESULT_DOMAINS) as PreviewDomain[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  role="tab"
                  aria-selected={activeDomain === d}
                  onClick={() => handleSelectDomain(d)}
                  className={`ra-pill-dark px-3.5 py-2 text-xs transition-all ${
                    activeDomain === d ? 'ra-pill-dark-selected shadow-sm' : ''
                  }`}
                >
                  {RESULT_DOMAINS[d].label}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={domainCardRef}
            className="cp-reveal rounded-2xl bg-[#F5F2EA] text-[#25352D] p-5 sm:p-8 shadow-editorial-lg space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D9E1DA] pb-4">
              <div>
                <div className="font-display text-lg font-bold text-[#25352D]">
                  {domainData.label} Executive View
                </div>
                <div className="text-xs text-[#5B6A62]">{domainData.tagline}</div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#D8A76A]/25 text-[#7A5218]">
                Demonstration Data
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {domainData.kpis.map((k) => (
                <div
                  key={k.label}
                  className="p-4 rounded-xl bg-white border border-[#D9E1DA] transition-transform hover:-translate-y-0.5"
                >
                  <div className="ra-meta">{k.label}</div>
                  <div className="font-display text-2xl font-bold text-[#25352D] mt-1 tabular-nums">{k.value}</div>
                  <div className="text-xs font-medium text-[#2E8060] mt-0.5">{k.delta}</div>
                </div>
              ))}
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer key={activeDomain} width="100%" height="100%">
                <BarChart data={domainData.data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: ct.tick }} />
                  <YAxis tick={{ fontSize: 11, fill: ct.tick }} />
                  <Tooltip />
                  <Bar dataKey="current" name="Current Period" fill={CHART_PALETTE[0]} radius={[5, 5, 0, 0]} />
                  <Bar dataKey="prior" name="Prior Period" fill={CHART_PALETTE[2]} radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          05 — INTERACTIVE AI ANALYST CONVERSATION (#F5F2EA Warm Ivory)
         ==================================================================== */}
      <section
        id="ai-analyst"
        className="min-h-[86vh] flex flex-col justify-center bg-[#F5F2EA] py-20 lg:py-28 border-b border-[#D9E1DA]"
      >
        <div className="max-w-[1380px] w-full mx-auto px-4 sm:px-6 lg:px-10 grid lg:grid-cols-12 gap-10 items-start">
          <div className="cp-reveal lg:col-span-5 space-y-5">
            <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#174B3A]">
              05 — AI Analyst
            </div>
            <h2 className="cine-section-display text-[#25352D]">
              Ask your data
              <br />
              <span className="italic text-[#174B3A]">anything.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#48574E] leading-relaxed">
              Click a sample business question or type your own below to see how Ready Analyst AI responds with
              verified numbers and inline charts.
            </p>

            <div className="space-y-2">
              {AI_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => askAiQuestion(p.q, p.id)}
                  className="w-full text-left px-4 py-3 rounded-xl border border-[#D9E1DA] bg-white hover:border-[#174B3A] hover:bg-[#E3EAE3]/60 text-xs sm:text-sm font-medium text-[#25352D] transition-all flex items-center justify-between gap-2"
                >
                  <span>&ldquo;{p.q}&rdquo;</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#174B3A] shrink-0" />
                </button>
              ))}
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onTryAiAnalyst}
                className="btn-forest px-5 py-3 text-sm inline-flex items-center gap-2 transition-transform hover:-translate-y-0.5"
              >
                <MessageSquareText className="w-4 h-4" />
                Try AI Analyst on Your Data
              </button>
              <button
                type="button"
                onClick={() =>
                  setMessages([
                    { id: 'reset-u', role: 'user', text: AI_PRESETS[0].q },
                    {
                      id: 'reset-a',
                      role: 'assistant',
                      text: AI_PRESETS[0].text,
                      bullets: AI_PRESETS[0].bullets,
                      chart: AI_PRESETS[0].chart,
                      chartLabel: AI_PRESETS[0].chartLabel,
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#D9E1DA] bg-white hover:bg-[#E3EAE3] text-xs font-semibold text-[#35483D]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Chat
              </button>
            </div>
          </div>

          <div className="cp-reveal lg:col-span-7 rounded-2xl bg-white border border-[#D9E1DA] shadow-editorial-lg overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-[#174B3A] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Sparkles className="w-4 h-4 text-[#D8A76A] shrink-0" />
                Ready Analyst AI · Interactive Sample Conversation
              </div>
              <span className="text-[11px] font-mono text-[#C7D8C5] shrink-0">242 audited records</span>
            </div>

            <div className="p-4 sm:p-5 space-y-4 max-h-[430px] overflow-y-auto bg-[#FDFDFC]">
              {messages.map((m) => (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {m.role === 'user' ? (
                    <div className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-sm bg-[#174B3A] text-white text-xs sm:text-sm font-medium shadow-sm">
                      {m.text}
                    </div>
                  ) : (
                    <div className="w-full max-w-[94%] p-4 rounded-2xl rounded-bl-sm bg-[#F5F2EA] border border-[#D9E1DA] space-y-3">
                      <div className="text-xs sm:text-sm font-semibold text-[#25352D]">{m.text}</div>
                      {m.bullets && (
                        <ul className="space-y-1 text-xs text-[#48574E] list-disc pl-4">
                          {m.bullets.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      )}
                      {m.chart && (
                        <div className="pt-2 border-t border-[#D9E1DA]">
                          <div className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[#174B3A] mb-1.5">
                            {m.chartLabel}
                          </div>
                          <div className="h-36 w-full bg-white rounded-lg p-2 border border-[#D9E1DA]">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={m.chart} margin={{ top: 6, right: 10, left: -16, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                                <XAxis dataKey="name" tick={{ fontSize: 10.5, fill: ct.tick }} />
                                <YAxis tick={{ fontSize: 10.5, fill: ct.tick }} />
                                <Tooltip />
                                <Bar dataKey="val" fill="#174B3A" radius={[4, 4, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {isThinking && (
                <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E3EAE3] text-xs font-medium text-[#174B3A]">
                  <span className="w-2 h-2 rounded-full bg-[#174B3A] animate-bounce" />
                  Analyzing cleaned dataset...
                </div>
              )}
              <div ref={chatBottomRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                askAiQuestion(chatInput);
              }}
              className="p-3.5 border-t border-[#D9E1DA] bg-white flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask a sample question (e.g., How can we grow profit?)..."
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[#D9E1DA] bg-[#F5F2EA]/70 text-xs sm:text-sm text-[#25352D] placeholder:text-[#65736B] focus:outline-none focus:border-[#174B3A]"
              />
              <button
                type="submit"
                disabled={!chatInput.trim() || isThinking}
                className="btn-forest px-4 py-2.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0"
              >
                Send <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* ====================================================================
          06 — MEMORABLE FINAL BRAND REVEAL (#252923 -> #174B3A Glow)
         ==================================================================== */}
      <section
        id="brand-reveal"
        className="relative min-h-[76vh] flex flex-col justify-center bg-[#252923] text-[#F5F2EA] py-24 lg:py-32 overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(46,128,96,0.28)_0%,rgba(37,41,35,0)_68%)]"
        />

        <div className="relative z-10 max-w-[1100px] mx-auto px-4 sm:px-6 text-center space-y-7">
          <div className="cp-brand-reveal-item inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-white p-2.5 shadow-editorial-lg border border-[#C7D8C5]/40">
            <img src="/logo.jpg" alt="Ready Analyst AI logo" className="w-full h-full object-contain" />
          </div>

          <h2 className="cp-brand-reveal-item font-serifDisplay text-5xl sm:text-7xl lg:text-[84px] leading-[0.98] tracking-tight text-white">
            READY ANALYST AI
          </h2>

          <p className="cp-brand-reveal-item font-display text-lg sm:text-2xl text-[#C7D8C5] tracking-wide">
            From Raw Data to Real Intelligence.
          </p>

          <div className="cp-brand-reveal-item flex flex-wrap items-center justify-center gap-3 pt-4">
            <button
              type="button"
              onClick={onGetStarted}
              className="px-7 py-3.5 rounded-xl bg-[#D8A76A] text-[#252923] font-display text-sm font-bold hover:bg-[#E4B87E] transition-all hover:-translate-y-0.5 inline-flex items-center gap-2 shadow-editorial"
            >
              Start Analyzing Free <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTryAiAnalyst}
              className="px-6 py-3.5 rounded-xl bg-[#174B3A] border border-[#4D8B72] text-white font-display text-sm font-semibold hover:bg-[#1E5C47] transition-all hover:-translate-y-0.5"
            >
              Try AI Analyst
            </button>
            <button
              type="button"
              onClick={onRunDataset}
              className="px-6 py-3.5 rounded-xl border border-white/25 text-white hover:bg-white/10 font-display text-sm font-semibold transition-colors inline-flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              Upload Dataset
            </button>
          </div>
        </div>
      </section>

      {/* ====================================================================
          PROFESSIONAL ENTERPRISE FOOTER
         ==================================================================== */}
      <footer className="bg-[#1C211D] text-[#C7D8C5] border-t border-white/10">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-white p-1 shrink-0">
                <img src="/logo.jpg" alt="Ready Analyst AI" className="w-full h-full object-contain" />
              </div>
              <div>
                <div className="font-display text-sm font-bold text-white">Ready Analyst AI</div>
                <div className="text-[11px] text-[#A6B49B]">Modern Editorial Intelligence</div>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-[#A6B49B]">
              Autonomous data cleaning, statistical verification, Ready Dash interactive BI, and natural-language
              analytics built for modern teams.
            </p>
          </div>

          <div className="space-y-3">
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#D8A76A]">Platform</div>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={onRunDataset} className="hover:text-white transition-colors">
                  Dataset Upload & Profiling
                </button>
              </li>
              <li>
                <button type="button" onClick={onOpenBuilder} className="hover:text-white transition-colors">
                  Ready Dash Studio
                </button>
              </li>
              <li>
                <button type="button" onClick={onTryAiAnalyst} className="hover:text-white transition-colors">
                  AI Data Analyst
                </button>
              </li>
              <li>
                <button type="button" onClick={onSignIn} className="hover:text-white transition-colors">
                  BI & MIS Reporting
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#D8A76A]">
              Explore Sections
            </div>
            <ul className="space-y-2 text-xs">
              {NAV_LINKS.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => scrollToChapter(l.id)}
                    className="hover:text-white transition-colors"
                  >
                    {l.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#D8A76A]">
              Get Started
            </div>
            <p className="text-xs text-[#A6B49B] leading-relaxed">
              Launch your private analytics workspace with CSV, Excel, JSON, or SQLite data in seconds.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onGetStarted}
                className="px-4 py-2 rounded-lg bg-[#2E8060] text-white text-xs font-semibold hover:bg-[#174B3A] transition-colors"
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 rounded-lg border border-white/20 text-white text-xs font-semibold hover:bg-white/10 transition-colors"
              >
                Sign In
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#87938A]">
            <div>© {new Date().getFullYear()} Ready Analyst AI. All rights reserved.</div>
            <div>From Raw Data to Real Intelligence.</div>
          </div>
        </div>
      </footer>
    </div>
  );
};
