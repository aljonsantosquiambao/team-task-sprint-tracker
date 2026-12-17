"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  X,
  Download,
  FileText,
  ImageIcon,
  Loader2,
  AlertCircle,
} from "lucide-react";

import {
  formatFileSize,
  isImageAttachment,
  isPdfAttachment,
} from "@/lib/attachmentUtils";

import type {
  TaskAttachment,
} from "@/types/taskAttachment";

interface AttachmentPreviewModalProps {
  attachment: TaskAttachment;
  objectUrl: string | null;
  onClose: () => void;
  onDownload: (
    attachment: TaskAttachment
  ) => Promise<void>;
}

export default function AttachmentPreviewModal({
  attachment,
  objectUrl,
  onClose,
  onDownload,
}: AttachmentPreviewModalProps) {
  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const closeButtonRef =
    useRef<HTMLButtonElement>(null);

  const downloadingRef = useRef(false);

  const titleId = useId();

  const descriptionId = useId();

  const [isDownloading, setIsDownloading] =
    useState(false);

  const [imageError, setImageError] =
    useState(false);

  const [error, setError] = useState("");

  const isImage = isImageAttachment(
    attachment.content_type
  );

  const isPdf = isPdfAttachment(
    attachment.content_type
  );

  /**
   * Open the native modal dialog.
   *
   * showModal provides modal focus handling
   * and makes the background inert.
   */
  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    const previousFocus =
      document.activeElement;

    if (!dialog.open) {
      dialog.showModal();
    }

    closeButtonRef.current?.focus();

    return () => {
      if (dialog.open) {
        dialog.close();
      }

      if (
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected
      ) {
        previousFocus.focus();
      }
    };
  }, []);

  /**
   * Download the currently selected attachment.
   */
  async function handleDownload() {
    if (downloadingRef.current) {
      return;
    }

    downloadingRef.current = true;

    setIsDownloading(true);

    setError("");

    try {
      await onDownload(attachment);
    } catch {
      setError(
        "Unable to download the attachment. " +
        "Please try again."
      );
    } finally {
      downloadingRef.current = false;

      setIsDownloading(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/60"
    >
      <div className="flex max-h-[90dvh] flex-col">
        {/* Modal header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-lg font-semibold text-slate-900"
            >
              Attachment preview
            </h2>

            <p
              id={descriptionId}
              className="mt-1 break-all text-sm text-slate-500"
            >
              {attachment.file_name}
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close attachment preview"
            className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X size={21} />
          </button>
        </div>

        {/* Scrollable modal content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Image preview */}
          {isImage &&
            objectUrl &&
            !imageError && (
              <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- Authenticated temporary Blob URL */}
                <img
                  src={objectUrl}
                  alt={attachment.file_name}
                  onError={() =>
                    setImageError(true)
                  }
                  className="max-h-[55vh] max-w-full rounded-lg object-contain"
                />
              </div>
            )}

          {/* Image unavailable */}
          {isImage &&
            (!objectUrl || imageError) && (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-5 py-12 text-center">
                <ImageIcon
                  size={48}
                  className="text-slate-400"
                />

                <p className="text-sm font-semibold text-slate-700">
                  Image preview unavailable
                </p>

                <p className="text-xs text-slate-500">
                  Download the attachment to
                  view the original file.
                </p>
              </div>
            )}

          {/* PDF document information */}
          {isPdf && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-5 py-12 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                <FileText size={44} />
              </div>

              <h3 className="text-base font-semibold text-slate-800">
                PDF Document
              </h3>

              <p className="max-w-full break-all text-sm text-slate-600">
                {attachment.file_name}
              </p>

              <p className="text-xs text-slate-500">
                {formatFileSize(
                  attachment.file_size
                )}
                {" · "}
                {attachment.content_type}
              </p>

              <p className="max-w-md text-sm leading-relaxed text-slate-500">
                Inline PDF rendering is not
                enabled. Download this document
                to view its contents using your
                PDF reader.
              </p>
            </div>
          )}

          {/* Unsupported attachment */}
          {!isImage && !isPdf && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center">
              <p className="text-sm text-slate-600">
                Preview is unavailable for this
                attachment type.
              </p>
            </div>
          )}

          {/* Attachment information */}
          <div className="rounded-xl border border-slate-200 p-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-800">
              File information
            </h3>

            <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">
                  File name
                </dt>

                <dd className="mt-1 break-all font-medium text-slate-700">
                  {attachment.file_name}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500">
                  File size
                </dt>

                <dd className="mt-1 font-medium text-slate-700">
                  {formatFileSize(
                    attachment.file_size
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500">
                  Content type
                </dt>

                <dd className="mt-1 break-all font-medium text-slate-700">
                  {attachment.content_type}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500">
                  Uploaded
                </dt>

                <dd className="mt-1 font-medium text-slate-700">
                  {new Date(
                    attachment.created_at
                  ).toLocaleString("en-PH")}
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-slate-100 pt-3">
              <p className="text-xs text-slate-500">
                Caption
              </p>

              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">
                {attachment.caption || (
                  <span className="italic text-slate-400">
                    No caption provided.
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* Download error */}
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle
                size={18}
                className="shrink-0"
              />

              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Modal footer */}
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>

          <button
            type="button"
            disabled={isDownloading}
            onClick={() =>
              void handleDownload()
            }
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDownloading ? (
              <Loader2
                size={17}
                className="animate-spin"
              />
            ) : (
              <Download size={17} />
            )}

            {isDownloading
              ? "Downloading..."
              : "Download"}
          </button>
        </div>
      </div>
    </dialog>
  );
}