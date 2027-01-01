export interface User {
  id: string;
  email: string;
  full_name: string;
  role?: string;
  created_at: string;
}

export interface AnalysisSummary {
  id: string;
  dataset_id: string;
  dataset_name: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  current_step: number;
  progress_percent: number;
  data_quality_score: number;
  detected_domain: string;
  error_message?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  created_at: string;
}

export interface AgentLog {
  id: string;
  step_number: number;
  agent_name: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  current_task: string;
  progress_percent: number;
  duration_seconds: number;
  summary: string;
  reasoning: string;
  error_message?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
}

export interface ChartSpec {
  id: string;
  type: 'area' | 'bar' | 'histogram' | 'pie' | 'scatter' | 'boxplot';
  title: string;
  subtitle: string;
  x_key: string;
  y_keys: string[];
  x_label: string;
  y_label: string;
  data: Record<string, any>[];
}

export interface AnalysisDashboard {
  id: string;
  dataset_id: string;
  dataset_name: string;
  original_filename: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  current_step: number;
  progress_percent: number;
  detected_domain: string;
  data_quality_score: number;
  error_message?: string | null;
  kpis: {
    total_records: number;
    cleaned_records: number;
    total_columns: number;
    missing_values: number;
    duplicate_records: number;
    data_quality_score: number;
    completion_status: string;
  };
  understanding?: any;
  cleaning?: any;
  transformation?: any;
  eda?: any;
  statistical?: any;
  visualization?: {
    charts: ChartSpec[];
    correlation_heatmap: {
      columns: string[];
      matrix: number[][];
    };
  };
  insights?: {
    executive_summary: string;
    key_findings: { title: string; category: string; detail: string }[];
    opportunities: string[];
    risks: string[];
    recommendations: { title: string; priority: string; impact: string; action: string }[];
    statistical_limitations: string[];
  };
  agents: AgentLog[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  evidence?: Record<string, any> | null;
  created_at: string;
}

export interface PreviewResponse {
  dataset_id: string;
  version: 'original' | 'cleaned';
  columns: string[];
  rows: Record<string, any>[];
  total: number;
  total_records?: number;
  page: number;
  page_size: number;
  total_pages?: number;
}
