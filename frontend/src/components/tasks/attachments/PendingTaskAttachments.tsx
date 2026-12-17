
"use client";

import { useEffect, useState } from "react";

import {
  Paperclip,
  FileText,
  ImageIcon,
  Trash2,
  AlertCircle,
  Clock,
} from "lucide-react";

import AttachmentDropzone from "./AttachmentDropzone";

import {
  formatFileSize,
  isImageAttachment,
} from "@/lib/attachmentUtils";

import type {
  PendingTaskAttachment,
} from "@/hooks/usePendingTaskAttachments";

import type {
  TaskAttachmentListMeta,
} from "@/types/taskAttachment";

interface PendingTaskAttachmentsProps {
  attachments: PendingTaskAttachment[];
  meta: TaskAttachmentListMeta;
  error: string;
  disabled?: boolean;

  onFilesSelected: (
    files: File[],
    caption: string
  ) => Promise<void>;

  onRemove: (id: string) => void;

  onUpdateCaption: (
    id: string,
    caption: string
  ) => void;

  onClearError: () => void;
}

interface PendingImagePreviewProps {
  file: File;
}

function PendingImagePreview({
  file,
}: PendingImagePreviewProps) {
  const [previewUrl, setPreviewUrl] =
    useState<string | null>(null);

  const [hasError, setHasError] =
    useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(file);

    let active = true;

    queueMicrotask(() => {
      if (active) {
        setPreviewUrl(url);
      }
    });

    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  if (!previewUrl || hasError) {
    return (
      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
        <ImageIcon size={26} />
      </div>
    );
  }

  return (
    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={previewUrl}
        alt={file.name}
        onError={() => setHasError(true)}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export default function PendingTaskAttachments({
  attachments,
  meta,
  error,
  disabled = false,
  onFilesSelected,
  onRemove,
  onUpdateCaption,
  onClearError,
}: PendingTaskAttachmentsProps) {
  return (
    <section
      aria-label="Pending task attachments"
      className="space-y-4 border-t border-slate-200 pt-6"
    >
      {/* Section heading */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          <Paperclip size={21} />
        </div>

        <div className="min-w-0">
          <h3 className="text-base font-semibold text-slate-900">
            Task attachments
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            Add supporting images and documents
            to this task.
          </p>
        </div>
      </div>

      {/* Upload timing information */}
      <div className="flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-700">
        <Clock
          size={17}
          className="mt-0.5 shrink-0"
        />

        <p>
          Selected files will be uploaded after
          the task is successfully created.
        </p>
      </div>

      {/* Validation errors */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle
            size={18}
            className="mt-0.5 shrink-0"
          />

          <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">
            {error}
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={onClearError}
            className="shrink-0 text-xs font-medium underline disabled:opacity-50"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Existing reusable dropzone */}
      <AttachmentDropzone
        meta={meta}
        disabled={disabled}
        onFilesSelected={onFilesSelected}
      />

      {/* Pending attachments */}
      {attachments.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-800">
              Selected attachments
            </h4>

            <span className="text-xs text-slate-500">
              {attachments.length}{" "}
              {attachments.length === 1
                ? "file"
                : "files"}
            </span>
          </div>

          <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
            {attachments.map((attachment) => (
              <div
                key={attachment.id}
                className="rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="flex items-start gap-3">
                  {isImageAttachment(
                    attachment.file.type
                  ) ? (
                    <PendingImagePreview
                      file={attachment.file}
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
                      <FileText size={28} />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p
                      title={attachment.file.name}
                      className="break-all text-sm font-semibold text-slate-800"
                    >
                      {attachment.file.name}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      {formatFileSize(
                        attachment.file.size
                      )}
                    </p>

                    <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                      <Clock size={12} />
                      Pending upload
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onRemove(attachment.id)
                    }
                    title="Remove selected attachment"
                    aria-label={`Remove ${attachment.file.name}`}
                    className="shrink-0 rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>

                {/* Individual file caption */}
                <div className="mt-3">
                  <label
                    htmlFor={`pending-caption-${attachment.id}`}
                    className="mb-1 block text-xs font-medium text-slate-600"
                  >
                    Caption (optional)
                  </label>

                  <textarea
                    id={`pending-caption-${attachment.id}`}
                    rows={2}
                    value={attachment.caption}
                    maxLength={meta.max_caption_length}
                    disabled={disabled}
                    onChange={(event) =>
                      onUpdateCaption(
                        attachment.id,
                        event.target.value
                      )
                    }
                    placeholder="Describe this attachment..."
                    className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                  />

                  <p className="mt-1 text-right text-xs text-slate-400">
                    {attachment.caption.length}
                    {" / "}
                    {meta.max_caption_length}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {attachments.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center">
          <Paperclip
            size={22}
            className="mx-auto text-slate-400"
          />

          <p className="mt-2 text-sm font-medium text-slate-600">
            No attachments selected
          </p>

          <p className="mt-1 text-xs text-slate-400">
            Attachments are optional.
          </p>
        </div>
      )}
    </section>
  );
}
