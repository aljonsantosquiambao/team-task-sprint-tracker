"use client";

import { useId, useRef, useState } from "react";

import {
  FileText,
  ImageIcon,
  Eye,
  Download,
  Pencil,
  Trash2,
  Loader2,
  Check,
  X,
} from "lucide-react";

import { formatFileSize } from "@/lib/attachmentUtils";

import type {
  TaskAttachment,
} from "@/types/taskAttachment";

interface AttachmentItemProps {
  attachment: TaskAttachment;
  currentUserId: string;
  isAdmin: boolean;
  maxCaptionLength: number;
  disabled?: boolean;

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

type AttachmentAction =
  | "preview"
  | "download"
  | "update"
  | "delete";

function formatAttachmentDate(
  value: string
): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return date.toLocaleString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function AttachmentItem({
  attachment,
  currentUserId,
  isAdmin,
  maxCaptionLength,
  disabled = false,
  onPreview,
  onDownload,
  onUpdateCaption,
  onDelete,
}: AttachmentItemProps) {
  const captionId = useId();

  const actionRef = useRef(false);

  const [isEditing, setIsEditing] =
    useState(false);

  const [isConfirmingDelete, setIsConfirmingDelete] =
    useState(false);

  const [caption, setCaption] = useState(
    attachment.caption ?? ""
  );

  const [activeAction, setActiveAction] =
    useState<AttachmentAction | null>(null);

  const [error, setError] = useState("");

  const isImage = [
    "image/png",
    "image/jpeg",
    "image/webp",
  ].includes(attachment.content_type);

  const isPdf =
    attachment.content_type === "application/pdf";

  const canPreview = isImage || isPdf;

  const canManage =
    isAdmin ||
    attachment.uploaded_by === currentUserId;

  const isBusy = activeAction !== null;

  const isDisabled = disabled || isBusy;

  const buttonClass =
    "inline-flex items-center gap-1.5 " +
    "rounded-lg px-2.5 py-2 text-xs " +
    "font-medium text-slate-600 " +
    "transition hover:bg-slate-100 " +
    "hover:text-blue-600 " +
    "disabled:cursor-not-allowed " +
    "disabled:opacity-50";

  /**
   * Prevent overlapping actions on the same file.
   */
  async function runAction(
    action: AttachmentAction,
    operation: () => Promise<void>
  ) {
    if (isDisabled || actionRef.current) {
      return;
    }

    actionRef.current = true;

    setActiveAction(action);

    setError("");

    try {
      await operation();
    } catch {
      setError(
        "Unable to complete the attachment action. " +
        "Please try again."
      );
    } finally {
      actionRef.current = false;

      setActiveAction(null);
    }
  }

  function startEditing() {
    if (!canManage || isDisabled) {
      return;
    }

    setCaption(attachment.caption ?? "");

    setError("");

    setIsConfirmingDelete(false);

    setIsEditing(true);
  }

  function cancelEditing() {
    setCaption(attachment.caption ?? "");

    setError("");

    setIsEditing(false);
  }

  async function handleSaveCaption() {
    if (!canManage || isDisabled) {
      return;
    }

    const normalizedCaption = caption.trim();

    if (
      normalizedCaption.length >
      maxCaptionLength
    ) {
      setError(
        `Caption cannot exceed ` +
        `${maxCaptionLength} characters.`
      );

      return;
    }

    if (
      normalizedCaption ===
      (attachment.caption ?? "")
    ) {
      setIsEditing(false);

      return;
    }

    await runAction("update", async () => {
      const success = await onUpdateCaption(
        attachment.id,
        normalizedCaption
      );

      if (success) {
        setIsEditing(false);
      } else {
        setError("Unable to update the caption.");
      }
    });
  }

  async function handleDelete() {
    if (
      !canManage ||
      !isConfirmingDelete ||
      isDisabled
    ) {
      return;
    }

    await runAction("delete", async () => {
      const success = await onDelete(
        attachment.id
      );

      if (success) {
        setIsConfirmingDelete(false);
      } else {
        setError(
          "Unable to delete the attachment. " +
          "Refresh the attachment list before retrying."
        );
      }
    });
  }

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4">
      {/* File information */}
      <div className="flex items-start gap-3">
        <div
          className={[
            "flex h-11 w-11 shrink-0",
            "items-center justify-center rounded-lg",
            isImage
              ? "bg-blue-50 text-blue-600"
              : "bg-red-50 text-red-600",
          ].join(" ")}
        >
          {isImage ? (
            <ImageIcon size={23} />
          ) : (
            <FileText size={23} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p
            title={attachment.file_name}
            className="break-all text-sm font-semibold text-slate-900"
          >
            {attachment.file_name}
          </p>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span>
              {formatFileSize(
                attachment.file_size
              )}
            </span>

            <span aria-hidden="true">·</span>

            <span>
              {formatAttachmentDate(
                attachment.created_at
              )}
            </span>
          </div>

          {attachment.uploaded_by ===
            currentUserId && (
            <span className="mt-2 inline-block rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
              Uploaded by you
            </span>
          )}
        </div>
      </div>

      {/* Caption display and editor */}
      <div className="mt-3">
        {isEditing ? (
          <div className="space-y-2">
            <label
              htmlFor={captionId}
              className="block text-xs font-medium text-slate-700"
            >
              Attachment caption
            </label>

            <textarea
              id={captionId}
              rows={3}
              value={caption}
              maxLength={maxCaptionLength}
              disabled={isDisabled}
              onChange={(event) =>
                setCaption(event.target.value)
              }
              placeholder="Enter an attachment caption..."
              className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
            />

            <p className="text-right text-xs text-slate-500">
              {caption.length} / {maxCaptionLength}
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isDisabled}
                onClick={cancelEditing}
                className={buttonClass}
              >
                <X size={15} />
                Cancel
              </button>

              <button
                type="button"
                disabled={isDisabled}
                onClick={() =>
                  void handleSaveCaption()
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {activeAction === "update" ? (
                  <Loader2
                    size={15}
                    className="animate-spin"
                  />
                ) : (
                  <Check size={15} />
                )}

                Save caption
              </button>
            </div>
          </div>
        ) : (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">
            {attachment.caption || (
              <span className="italic text-slate-400">
                No caption provided.
              </span>
            )}
          </p>
        )}
      </div>

      {/* Attachment actions */}
      {!isEditing && !isConfirmingDelete && (
        <div className="mt-4 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-3">
          {canPreview && (
            <button
              type="button"
              disabled={isDisabled}
              onClick={() =>
                void runAction(
                  "preview",
                  () => onPreview(attachment)
                )
              }
              className={buttonClass}
            >
              {activeAction === "preview" ? (
                <Loader2
                  size={16}
                  className="animate-spin"
                />
              ) : (
                <Eye size={16} />
              )}

              Preview
            </button>
          )}

          <button
            type="button"
            disabled={isDisabled}
            onClick={() =>
              void runAction(
                "download",
                () => onDownload(attachment)
              )
            }
            className={buttonClass}
          >
            {activeAction === "download" ? (
              <Loader2
                size={16}
                className="animate-spin"
              />
            ) : (
              <Download size={16} />
            )}

            Download
          </button>

          {canManage && (
            <>
              <button
                type="button"
                disabled={isDisabled}
                onClick={startEditing}
                className={buttonClass}
              >
                <Pencil size={15} />
                Edit caption
              </button>

              <button
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  setError("");
                  setIsConfirmingDelete(true);
                }}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 size={16} />
                Delete
              </button>
            </>
          )}
        </div>
      )}

      {/* Delete confirmation */}
      {isConfirmingDelete && canManage && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="text-sm font-semibold text-red-800">
            Delete this attachment?
          </p>

          <p className="mt-1 text-xs leading-relaxed text-red-700">
            This will remove the attachment from
            the task. This action cannot be undone
            through the application.
          </p>

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              disabled={isDisabled}
              onClick={() =>
                setIsConfirmingDelete(false)
              }
              className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={isDisabled}
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {activeAction === "delete" ? (
                <Loader2
                  size={15}
                  className="animate-spin"
                />
              ) : (
                <Trash2 size={15} />
              )}

              Delete attachment
            </button>
          </div>
        </div>
      )}

      {/* Action errors */}
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700"
        >
          {error}
        </p>
      )}
    </article>
  );
}