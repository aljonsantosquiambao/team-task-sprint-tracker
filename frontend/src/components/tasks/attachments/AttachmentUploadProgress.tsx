"use client";

import {
  CheckCircle2,
  AlertCircle,
  Clock,
  FileText,
  ImageIcon,
  Loader2,
  X,
  XCircle,
} from "lucide-react";

import {
  formatFileSize,
  isImageAttachment,
} from "@/lib/attachmentUtils";

import type {
  AttachmentUploadItem,
  AttachmentUploadStatus,
} from "@/types/taskAttachment";

interface AttachmentUploadProgressProps {
  uploads: AttachmentUploadItem[];
  isUploading: boolean;
  onCancel: (uploadId: string) => void;
  onCancelAll: () => void;
  onClearFinished: () => void;
}

const STATUS_LABELS: Record<
  AttachmentUploadStatus,
  string
> = {
  pending: "Pending",
  uploading: "Uploading",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

function UploadStatusIcon({
  status,
}: {
  status: AttachmentUploadStatus;
}) {
  switch (status) {
    case "pending":
      return (
        <Clock
          size={16}
          className="text-slate-400"
        />
      );

    case "uploading":
      return (
        <Loader2
          size={16}
          className="animate-spin text-blue-600"
        />
      );

    case "completed":
      return (
        <CheckCircle2
          size={16}
          className="text-green-600"
        />
      );

    case "failed":
      return (
        <AlertCircle
          size={16}
          className="text-red-600"
        />
      );

    case "cancelled":
      return (
        <XCircle
          size={16}
          className="text-slate-400"
        />
      );
  }
}

function getProgressColor(
  status: AttachmentUploadStatus
): string {
  switch (status) {
    case "completed":
      return "bg-green-600";

    case "failed":
      return "bg-red-500";

    case "cancelled":
      return "bg-slate-400";

    default:
      return "bg-blue-600";
  }
}

export default function AttachmentUploadProgress({
  uploads,
  isUploading,
  onCancel,
  onCancelAll,
  onClearFinished,
}: AttachmentUploadProgressProps) {
  if (uploads.length === 0) {
    return null;
  }

  const completedCount = uploads.filter(
    (item) => item.status === "completed"
  ).length;

  const failedCount = uploads.filter(
    (item) => item.status === "failed"
  ).length;

  const cancelledCount = uploads.filter(
    (item) => item.status === "cancelled"
  ).length;

  const activeCount = uploads.filter(
    (item) =>
      item.status === "pending" ||
      item.status === "uploading"
  ).length;

  const finishedCount =
    completedCount +
    failedCount +
    cancelledCount;

  return (
    <section
      aria-label="Attachment upload progress"
      className="rounded-xl border border-slate-200 bg-white"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Upload progress
          </h3>

          <p
            aria-live="polite"
            className="mt-1 text-xs text-slate-500"
          >
            {completedCount} completed
            {" · "}
            {activeCount} remaining

            {failedCount > 0 && (
              <> · {failedCount} failed</>
            )}

            {cancelledCount > 0 && (
              <> · {cancelledCount} cancelled</>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isUploading && activeCount > 0 && (
            <button
              type="button"
              onClick={onCancelAll}
              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              Cancel all
            </button>
          )}

          {finishedCount > 0 && (
            <button
              type="button"
              disabled={isUploading}
              onClick={onClearFinished}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Clear finished
            </button>
          )}
        </div>
      </div>

      {/* Upload queue */}
      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
        {uploads.map((item) => {
          const isImage = isImageAttachment(
            item.file.type
          );

          const canCancel =
            item.status === "pending" ||
            item.status === "uploading";

          const progress = Math.min(
            100,
            Math.max(0, item.progress)
          );

          return (
            <div
              key={item.id}
              className="flex items-start gap-3 p-4"
            >
              {/* File icon */}
              <div
                className={[
                  "flex h-10 w-10 shrink-0",
                  "items-center justify-center",
                  "rounded-lg",
                  isImage
                    ? "bg-blue-50 text-blue-600"
                    : "bg-red-50 text-red-600",
                ].join(" ")}
              >
                {isImage ? (
                  <ImageIcon size={21} />
                ) : (
                  <FileText size={21} />
                )}
              </div>

              {/* File details */}
              <div className="min-w-0 flex-1">
                <p
                  title={item.file.name}
                  className="truncate text-sm font-medium text-slate-800"
                >
                  {item.file.name}
                </p>

                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">
                    {formatFileSize(item.file.size)}
                  </span>

                  <UploadStatusIcon
                    status={item.status}
                  />

                  <span className="text-xs text-slate-600">
                    {STATUS_LABELS[item.status]}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="mt-2 flex items-center gap-2">
                  <div
                    role="progressbar"
                    aria-label={`Upload progress for ${item.file.name}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"
                  >
                    <div
                      className={[
                        "h-full rounded-full",
                        "transition-all duration-300",
                        getProgressColor(item.status),
                      ].join(" ")}
                      style={{
                        width: `${progress}%`,
                      }}
                    />
                  </div>

                  <span className="w-10 text-right text-xs text-slate-500">
                    {progress}%
                  </span>
                </div>

                {item.error && (
                  <p className="mt-2 break-words text-xs text-red-600">
                    {item.error}
                  </p>
                )}

                {item.status === "cancelled" && (
                  <p className="mt-2 text-xs text-slate-500">
                    Upload cancelled locally.
                    Check the refreshed attachment list.
                  </p>
                )}
              </div>

              {/* Cancel individual upload */}
              {canCancel && (
                <button
                  type="button"
                  onClick={() => onCancel(item.id)}
                  title="Cancel upload"
                  aria-label={`Cancel upload of ${item.file.name}`}
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <X size={18} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}