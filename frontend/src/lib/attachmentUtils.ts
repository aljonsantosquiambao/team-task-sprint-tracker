import axios from "axios";

import type { User } from "@/types/auth";

import type { Task } from "@/services/taskService";

import type {
  AttachmentContentType,
  AttachmentPermissions,
  TaskAttachment,
  TaskAttachmentListMeta,
} from "@/types/taskAttachment";

export const ALLOWED_ATTACHMENT_TYPES:
  readonly AttachmentContentType[] = [
    "image/png",
    "image/jpeg",
    "image/webp",
    "application/pdf",
  ];

export const ALLOWED_ATTACHMENT_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".pdf",
] as const;

export const ATTACHMENT_ACCEPT = [
  ...ALLOWED_ATTACHMENT_TYPES,
  ...ALLOWED_ATTACHMENT_EXTENSIONS,
].join(",");

/**
 * Format attachment sizes for display.
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  if (bytes < 1024 * 1024 * 1024) {
    return `${(
      bytes /
      (1024 * 1024)
    ).toFixed(1)} MB`;
  }

  return `${(
    bytes /
    (1024 * 1024 * 1024)
  ).toFixed(1)} GB`;
}

/**
 * Determine whether an attachment is an image.
 */
export function isImageAttachment(
  contentType: string
): boolean {
  return [
    "image/png",
    "image/jpeg",
    "image/webp",
  ].includes(contentType);
}

/**
 * Determine whether an attachment is a PDF.
 */
export function isPdfAttachment(
  contentType: string
): boolean {
  return contentType === "application/pdf";
}

/**
 * Validate a selected file before uploading.
 *
 * Frontend validation is for user experience only.
 * Backend validation remains authoritative.
 */
export function validateAttachmentFile(
  file: File,
  limits: TaskAttachmentListMeta
): string | null {
  if (!file.name.trim()) {
    return "The file name is required.";
  }

  if (file.name.length > 255) {
    return "The file name is too long.";
  }

  if (file.size <= 0) {
    return "Empty files are not allowed.";
  }

  if (file.size > limits.max_file_size) {
    return (
      "File exceeds the maximum size of " +
      formatFileSize(limits.max_file_size) +
      "."
    );
  }

  const extensionIndex = file.name.lastIndexOf(".");

  const extension =
    extensionIndex >= 0
      ? file.name.slice(extensionIndex).toLowerCase()
      : "";

  const validExtension =
    ALLOWED_ATTACHMENT_EXTENSIONS.some(
      (allowed) => allowed === extension
    );

  if (!validExtension) {
    return "Unsupported file extension.";
  }

  const validContentType =
    ALLOWED_ATTACHMENT_TYPES.some(
      (allowed) => allowed === file.type
    );

  if (!validContentType) {
    return "Unsupported file type.";
  }

  if (limits.total >= limits.max_files) {
    return (
      `A task can contain a maximum of ` +
      `${limits.max_files} attachments.`
    );
  }

  if (
    limits.total_size + file.size >
    limits.max_total_size
  ) {
    return (
      "The combined attachment size exceeds " +
      formatFileSize(limits.max_total_size) +
      "."
    );
  }

  return null;
}

/**
 * Determine attachment permissions for the
 * authenticated user.
 */
export function getAttachmentPermissions(
  user: User | null,
  task: Task,
  attachment?: TaskAttachment
): AttachmentPermissions {
  const denied: AttachmentPermissions = {
    canView: false,
    canUpload: false,
    canDownload: false,
    canEdit: false,
    canDelete: false,
  };

  if (!user || !user.is_active) {
    return denied;
  }

  const isAdmin = user.role === "ADMIN";

  const isCreator = task.created_by === user.id;

  const isAssignee = task.assignee_id === user.id;

  const canAccess =
    isAdmin || isCreator || isAssignee;

  if (!canAccess) {
    return denied;
  }

  const isUploader =
    attachment?.uploaded_by === user.id;

  const canManageAttachment =
    !!attachment && (isAdmin || isUploader);

  return {
    canView: true,
    canUpload: true,
    canDownload: true,
    canEdit: canManageAttachment,
    canDelete: canManageAttachment,
  };
}

/**
 * Extract a readable message from a FastAPI
 * error response.
 */
function extractErrorMessage(
  data: unknown
): string | null {
  if (!data || typeof data !== "object") {
    return null;
  }

  const response = data as Record<string, unknown>;

  if (
    typeof response.detail === "string" &&
    response.detail.trim()
  ) {
    return response.detail;
  }

  if (Array.isArray(response.detail)) {
    const messages = response.detail
      .map((item: unknown) => {
        if (
          item &&
          typeof item === "object" &&
          "msg" in item &&
          typeof item.msg === "string"
        ) {
          return item.msg;
        }

        return null;
      })
      .filter(
        (message): message is string =>
          message !== null
      );

    if (messages.length > 0) {
      return messages.join("; ");
    }
  }

  if (
    typeof response.message === "string" &&
    response.message.trim()
  ) {
    return response.message;
  }

  return null;
}

/**
 * Convert API errors into readable attachment
 * error messages.
 *
 * Blob error responses are supported because
 * attachment downloads use responseType: "blob".
 */
export async function getAttachmentErrorMessage(
  error: unknown
): Promise<string> {
  if (axios.isCancel(error)) {
    return "The attachment request was cancelled.";
  }

  if (!axios.isAxiosError(error)) {
    return "An unexpected attachment error occurred.";
  }

  if (
    error.code === "ECONNABORTED" ||
    error.code === "ETIMEDOUT"
  ) {
    return "The attachment request timed out.";
  }

  if (!error.response) {
    return (
      "Unable to connect to the server. " +
      "Please check your connection."
    );
  }

  const status = error.response.status;

  let data: unknown = error.response.data;

  if (
    typeof Blob !== "undefined" &&
    data instanceof Blob
  ) {
    try {
      data =
        data.size <= 65536
          ? JSON.parse(await data.text())
          : null;
    } catch {
      data = null;
    }
  }

  const message = extractErrorMessage(data);

  switch (status) {
    case 400:
      return message ?? "Invalid attachment request.";

    case 401:
      return "Your session has expired. Please sign in again.";

    case 403:
      return "You do not have permission to perform this action.";

    case 404:
      return message ?? "The attachment was not found.";

    case 409:
      return message ?? "An attachment conflict occurred.";

    case 413:
      return message ?? "The attachment size limit was exceeded.";

    case 415:
      return message ?? "Unsupported attachment type.";

    case 422:
      return message ?? "Attachment validation failed.";

    case 429:
      return "Too many requests. Please try again later.";

    case 503:
      return "Attachment storage is temporarily unavailable.";

    default:
      return status >= 500
        ? "A server error occurred. Please try again later."
        : message ?? "The attachment request failed.";
  }
}