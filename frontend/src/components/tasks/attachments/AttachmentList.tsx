"use client";

import {
  Paperclip,
  RefreshCw,
  Loader2,
  AlertCircle,
  X,
} from "lucide-react";

import AttachmentItem from "./AttachmentItem";

import type {
  TaskAttachment,
  TaskAttachmentListMeta,
} from "@/types/taskAttachment";

interface AttachmentListProps {
  attachments: TaskAttachment[];
  meta: TaskAttachmentListMeta | null;

  currentUserId: string;
  isAdmin: boolean;

  isLoading: boolean;
  isUploading: boolean;
  isMutating: boolean;

  error: string | null;

  disabled?: boolean;

  onRefresh: () => Promise<boolean>;

  onClearError: () => void;

  onPreview: (
    attachment: TaskAttachment
  ) => Promise<void>;

  onDownload: (
    attachment: TaskAttachment
  ) => Promise<void>;

  onUpdateCaption: (
    attachmentId: string,
    caption: string
  ) => Promise<boolean>;

  onDelete: (
    attachmentId: string
  ) => Promise<boolean>;
}

export default function AttachmentList({
  attachments,
  meta,
  currentUserId,
  isAdmin,
  isLoading,
  isUploading,
  isMutating,
  error,
  disabled = false,
  onRefresh,
  onClearError,
  onPreview,
  onDownload,
  onUpdateCaption,
  onDelete,
}: AttachmentListProps) {
  const isBusy =
    disabled ||
    isLoading ||
    isUploading ||
    isMutating;

  const attachmentCount =
    meta?.total ?? attachments.length;

  const hasLoaded = meta !== null;

  return (
    <section
      aria-label="Task attachments"
      aria-busy={isLoading}
      className="space-y-4"
    >
      {/* Attachment list header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Paperclip size={20} />
          </div>

          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Attachments ({attachmentCount})
            </h3>

            <p className="mt-0.5 text-xs text-slate-500">
              Manage files associated with this task.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void onRefresh()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            size={15}
            className={
              isLoading ? "animate-spin" : ""
            }
          />

          Refresh
        </button>
      </div>

      {/* API error */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3"
        >
          <AlertCircle
            size={18}
            className="mt-0.5 shrink-0 text-red-600"
          />

          <p className="flex-1 break-words text-sm text-red-700">
            {error}
          </p>

          <button
            type="button"
            onClick={onClearError}
            aria-label="Dismiss attachment error"
            className="rounded p-1 text-red-500 hover:bg-red-100"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Initial loading state */}
      {isLoading && !hasLoaded && (
        <div
          role="status"
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white py-10"
        >
          <Loader2
            size={26}
            className="animate-spin text-blue-600"
          />

          <p className="text-sm text-slate-500">
            Loading attachments...
          </p>
        </div>
      )}

      {/* Unavailable state */}
      {!isLoading && !hasLoaded && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
          <p className="text-sm font-medium text-slate-700">
            Attachments are unavailable.
          </p>

          <p className="mt-1 text-xs text-slate-500">
            Refresh to retrieve the attachment list.
          </p>
        </div>
      )}

      {/* Empty state */}
      {hasLoaded &&
        attachments.length === 0 &&
        !isLoading && (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-white text-slate-400">
              <Paperclip size={25} />
            </div>

            <p className="mt-3 text-sm font-semibold text-slate-700">
              No attachments yet
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Upload images or PDF documents to
              associate them with this task.
            </p>
          </div>
        )}

      {/* Existing attachments */}
      {hasLoaded && attachments.length > 0 && (
        <div className="max-h-[480px] space-y-3 overflow-y-auto pr-1">
          {attachments.map((attachment) => (
            <AttachmentItem
              key={attachment.id}
              attachment={attachment}
              currentUserId={currentUserId}
              isAdmin={isAdmin}
              maxCaptionLength={
                meta.max_caption_length
              }
              disabled={isBusy}
              onPreview={onPreview}
              onDownload={onDownload}
              onUpdateCaption={onUpdateCaption}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}

      {/* Background refresh status */}
      {isLoading && hasLoaded && (
        <p
          role="status"
          className="flex items-center justify-center gap-2 text-xs text-slate-500"
        >
          <Loader2
            size={14}
            className="animate-spin"
          />

          Refreshing attachments...
        </p>
      )}
    </section>
  );
}