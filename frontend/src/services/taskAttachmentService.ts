import type { AxiosProgressEvent } from "axios";

import api from "@/lib/api";

import type {
  TaskAttachment,
  TaskAttachmentListMeta,
  TaskAttachmentResponse,
  TaskAttachmentListResponse,
  TaskAttachmentDeleteResponse,
  TaskAttachmentUploadPayload,
  TaskAttachmentUpdatePayload,
} from "@/types/taskAttachment";

const ATTACHMENT_TRANSFER_TIMEOUT = 120000;

export interface AttachmentRequestOptions {
  signal?: AbortSignal;
}

export interface AttachmentUploadOptions
  extends AttachmentRequestOptions {
  onProgress?: (progress: number) => void;
}

export interface AttachmentListResult {
  attachments: TaskAttachment[];
  meta: TaskAttachmentListMeta;
}

/**
 * Build the attachment collection endpoint.
 */
function getAttachmentsPath(taskId: string): string {
  return `/tasks/${encodeURIComponent(taskId)}/attachments`;
}

/**
 * Build an individual attachment endpoint.
 */
function getAttachmentPath(
  taskId: string,
  attachmentId: string
): string {
  return (
    `${getAttachmentsPath(taskId)}/` +
    encodeURIComponent(attachmentId)
  );
}

export const taskAttachmentService = {
  /**
   * Retrieve all attachments belonging to a task.
   */
  async getAttachments(
    taskId: string,
    options: AttachmentRequestOptions = {}
  ): Promise<AttachmentListResult> {
    const response =
      await api.get<TaskAttachmentListResponse>(
        getAttachmentsPath(taskId),
        {
          signal: options.signal,
        }
      );

    return {
      attachments: response.data.data,
      meta: response.data.meta,
    };
  },

  /**
   * Retrieve individual attachment metadata.
   */
  async getAttachment(
    taskId: string,
    attachmentId: string,
    options: AttachmentRequestOptions = {}
  ): Promise<TaskAttachment> {
    const response =
      await api.get<TaskAttachmentResponse>(
        getAttachmentPath(taskId, attachmentId),
        {
          signal: options.signal,
        }
      );

    return response.data.data;
  },

  /**
   * Upload a single attachment using multipart form data.
   */
  async uploadAttachment(
    taskId: string,
    payload: TaskAttachmentUploadPayload,
    options: AttachmentUploadOptions = {}
  ): Promise<TaskAttachment> {
    const formData = new FormData();

    formData.append(
      "file",
      payload.file,
      payload.file.name
    );

    if (
      payload.caption !== undefined &&
      payload.caption !== null
    ) {
      formData.append("caption", payload.caption);
    }

    const response =
      await api.post<TaskAttachmentResponse>(
        getAttachmentsPath(taskId),
        formData,
        {
          headers: {
            "Content-Type": undefined,
          },

          timeout: ATTACHMENT_TRANSFER_TIMEOUT,

          signal: options.signal,

          onUploadProgress: (
            event: AxiosProgressEvent
          ) => {
            if (
              !event.total ||
              event.total <= 0
            ) {
              return;
            }

            const progress = Math.min(
              99,
              Math.max(
                0,
                Math.round(
                  (event.loaded / event.total) * 100
                )
              )
            );

            options.onProgress?.(progress);
          },
        }
      );

    options.onProgress?.(100);

    return response.data.data;
  },

  /**
   * Download attachment content through an
   * authenticated API request.
   */
  async downloadAttachment(
    taskId: string,
    attachmentId: string,
    options: AttachmentRequestOptions = {}
  ): Promise<Blob> {
    const response = await api.get<Blob>(
      `${getAttachmentPath(taskId, attachmentId)}/download`,
      {
        responseType: "blob",

        timeout: ATTACHMENT_TRANSFER_TIMEOUT,

        signal: options.signal,
      }
    );

    return response.data;
  },

  /**
   * Update an existing attachment caption.
   */
  async updateAttachment(
    taskId: string,
    attachmentId: string,
    payload: TaskAttachmentUpdatePayload,
    options: AttachmentRequestOptions = {}
  ): Promise<TaskAttachment> {
    const response =
      await api.patch<TaskAttachmentResponse>(
        getAttachmentPath(taskId, attachmentId),
        payload,
        {
          signal: options.signal,
        }
      );

    return response.data.data;
  },

  /**
   * Delete an existing attachment.
   */
  async deleteAttachment(
    taskId: string,
    attachmentId: string,
    options: AttachmentRequestOptions = {}
  ): Promise<void> {
    await api.delete<TaskAttachmentDeleteResponse>(
      getAttachmentPath(taskId, attachmentId),
      {
        signal: options.signal,
      }
    );
  },
};