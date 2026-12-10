
export type ReportHistoryStatus = "DRAFT" | "FINALIZED";

export interface ReportHistoryPayload {
  start_date: string;
  end_date: string;
  position?: string | null;
  office?: string | null;
  division?: string | null;
  approver_name?: string | null;
  approver_position?: string | null;
  submitted_date?: string | null;
  approved_date?: string | null;
  accomplishments: string[];
}

export interface ReportHistoryCreate
  extends ReportHistoryPayload {
  user_id?: string | null;
}

export type ReportHistoryUpdate = ReportHistoryPayload;

export interface ReportHistoryItem {
  id: string;
  description: string;
  sort_order: number;
}

export interface ReportHistory {
  id: string;
  user_id: string;
  full_name: string;
  start_date: string;
  end_date: string;
  position: string | null;
  office: string | null;
  division: string | null;
  approver_name: string | null;
  approver_position: string | null;
  submitted_date: string | null;
  approved_date: string | null;
  status: ReportHistoryStatus;
  created_at: string;
  updated_at: string;
  finalized_at: string | null;
  items: ReportHistoryItem[];
}

export interface ReportHistorySummary {
  id: string;
  user_id: string;
  full_name: string;
  start_date: string;
  end_date: string;
  status: ReportHistoryStatus;
  total_accomplishments: number;
  created_at: string;
  updated_at: string;
  finalized_at: string | null;
}

export interface ReportHistoryList {
  total: number;
  total_drafts: number;
  total_finalized: number;
  reports: ReportHistorySummary[];
}

export interface ReportHistoryFilters {
  status?: ReportHistoryStatus;
  search?: string;
  start_date?: string;
  end_date?: string;
  skip?: number;
  limit?: number;
}

export interface ReportHistoryApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}
