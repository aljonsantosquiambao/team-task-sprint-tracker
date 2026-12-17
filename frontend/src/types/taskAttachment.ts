export type AttachmentContentType =
  | "image/png"
  | "image/jpeg"
  | "image/webp"
  | "application/pdf";

export interface TaskAttachment {
  id: string;
  task_id: string;
  uploaded_by: string;
  file_name: string;
  content_type: AttachmentContentType;
  file_size: number;
  caption: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskAttachmentListMeta {
  total: number;
  total_size: number;
  max_files: number;
  max_file_size: number;
  max_total_size: number;
  max_caption_length: number;
}

export interface TaskAttachmentResponse {
  success: boolean;
  message: string;
  data: TaskAttachment;
}

export interface TaskAttachmentListResponse {
  success: boolean;
  message: string;
  data: TaskAttachment[];
  meta: TaskAttachmentListMeta;
}

export interface TaskAttachmentDeleteResponse {
  success: boolean;
  message: string;
  data: null;
}

export interface TaskAttachmentUploadPayload {
  file: File;
  caption?: string | null;
}

export interface TaskAttachmentUpdatePayload {
  caption: string | null;
}

export type AttachmentUploadStatus =
  | "pending"
  | "uploading"
  | "completed"
  | "failed"
  | "cancelled";

export interface AttachmentUploadItem {
  id: string;
  file: File;
  caption: string;
  progress: number;
  status: AttachmentUploadStatus;
  error?: string;
  attachment?: TaskAttachment;
}

export interface AttachmentPreview {
  attachment: TaskAttachment;
  objectUrl: string | null;
}

export interface AttachmentPermissions {
  canView: boolean;
  canUpload: boolean;
  canDownload: boolean;
  canEdit: boolean;
  canDelete: boolean;
}