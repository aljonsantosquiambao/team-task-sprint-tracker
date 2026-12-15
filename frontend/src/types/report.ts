
export interface AccomplishmentReportRequest {
  start_date: string;
  end_date: string;
  user_id?: string | null;
}

export interface AccomplishmentItem {
  task_id: string;
  title: string;
  description: string | null;
  descriptions: string[];
  completed_at: string;
}

export interface AccomplishmentReportResponse {
  user_id: string;
  full_name: string;
  position: string | null;
  office: string | null;
  division: string | null;
  default_approver_name: string | null;
  default_approver_position: string | null;
  start_date: string;
  end_date: string;
  total_accomplishments: number;
  accomplishments: AccomplishmentItem[];
}

export interface AccomplishmentReportExportRequest
  extends AccomplishmentReportRequest {
  full_name: string;
  position: string;
  office: string;
  accomplishments: string[];
  submitted_date?: string | null;
  approver_name?: string | null;
  approver_position?: string | null;
  approved_date?: string | null;
}

export interface AccomplishmentReportApiResponse {
  success: boolean;
  message: string;
  data: AccomplishmentReportResponse;
}