"use client";

import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";

import {
  UploadCloud,
  Paperclip,
  AlertCircle,
} from "lucide-react";

import {
  ATTACHMENT_ACCEPT,
  formatFileSize,
} from "@/lib/attachmentUtils";

import type {
  TaskAttachmentListMeta,
} from "@/types/taskAttachment";

interface AttachmentDropzoneProps {
  meta: TaskAttachmentListMeta | null;
  disabled?: boolean;
  isUploading?: boolean;
  onFilesSelected: (
    files: File[],
    caption: string
  ) => Promise<void>;
}

export default function AttachmentDropzone({
  meta,
  disabled = false,
  isUploading = false,
  onFilesSelected,
}: AttachmentDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const dragDepthRef = useRef(0);

  const submittingRef = useRef(false);

  const inputId = useId();

  const captionId = useId();

  const [isDragging, setIsDragging] =
    useState(false);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [caption, setCaption] = useState("");

  const [error, setError] = useState("");

  const remainingFiles = meta
    ? Math.max(0, meta.max_files - meta.total)
    : 0;

  const remainingSize = meta
    ? Math.max(
        0,
        meta.max_total_size - meta.total_size
      )
    : 0;

  const isFull =
    !!meta &&
    (
      remainingFiles === 0 ||
      remainingSize === 0
    );

  const isDisabled =
    disabled ||
    isUploading ||
    isSubmitting ||
    !meta ||
    isFull;

  const maxCaptionLength =
    meta?.max_caption_length ?? 500;

  /**
   * Pass selected files to the attachment hook.
   */
  async function handleFiles(files: File[]) {
    if (
      isDisabled ||
      submittingRef.current ||
      files.length === 0 ||
      !meta
    ) {
      return;
    }

    setError("");

    if (files.length > remainingFiles) {
      setError(
        `You can add only ${remainingFiles} more ` +
        `attachment(s) to this task.`
      );

      return;
    }

    const combinedSize = files.reduce(
      (total, file) => total + file.size,
      0
    );

    if (combinedSize > remainingSize) {
      setError(
        "The selected files exceed the remaining " +
        `storage limit of ${formatFileSize(remainingSize)}.`
      );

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

    submittingRef.current = true;

    setIsSubmitting(true);

    try {
      await onFilesSelected(
        files,
        normalizedCaption
      );

      setCaption("");
    } catch {
      setError(
        "Unable to process the selected attachments."
      );
    } finally {
      submittingRef.current = false;

      setIsSubmitting(false);
    }
  }

  /**
   * Handle native file selection.
   */
  function handleInputChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(
      event.currentTarget.files ?? []
    );

    // Allow selecting the same file again.
    event.currentTarget.value = "";

    void handleFiles(files);
  }

  /**
   * Open the native file picker.
   */
  function openFilePicker() {
    if (
      isDisabled ||
      submittingRef.current
    ) {
      return;
    }

    inputRef.current?.click();
  }

  /**
   * Track nested drag events to prevent flickering.
   */
  function handleDragEnter(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();

    event.stopPropagation();

    if (
      isDisabled ||
      !event.dataTransfer.types.includes("Files")
    ) {
      return;
    }

    dragDepthRef.current += 1;

    setIsDragging(true);
  }

  function handleDragOver(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();

    event.stopPropagation();

    event.dataTransfer.dropEffect =
      isDisabled ? "none" : "copy";
  }

  function handleDragLeave(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();

    event.stopPropagation();

    dragDepthRef.current = Math.max(
      0,
      dragDepthRef.current - 1
    );

    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  }

  /**
   * Prevent default browser file navigation
   * and process dropped files.
   */
  function handleDrop(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();

    event.stopPropagation();

    dragDepthRef.current = 0;

    setIsDragging(false);

    if (isDisabled) {
      return;
    }

    const files = Array.from(
      event.dataTransfer.files
    );

    void handleFiles(files);
  }

  return (
    <div className="space-y-4">
      {/* Attachment quota */}
      {meta && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Paperclip
                size={16}
                className="text-slate-500"
              />

              <span className="text-sm font-medium text-slate-700">
                {meta.total} of {meta.max_files} files
              </span>
            </div>

            <span className="text-xs text-slate-500">
              {formatFileSize(meta.total_size)}
              {" / "}
              {formatFileSize(meta.max_total_size)}
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Attachment storage usage"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(
              100,
              Math.round(
                (meta.total_size /
                  meta.max_total_size) *
                  100
              )
            )}
            className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{
                width: `${Math.min(
                  100,
                  (meta.total_size /
                    meta.max_total_size) *
                    100
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Optional caption */}
      <div>
        <label
          htmlFor={captionId}
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Caption (optional)
        </label>

        <textarea
          id={captionId}
          rows={2}
          value={caption}
          maxLength={maxCaptionLength}
          disabled={isDisabled}
          onChange={(event) =>
            setCaption(event.target.value)
          }
          placeholder="Enter a description before selecting files..."
          className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
        />

        <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
          <span>
            Applied to all files in this selection.
          </span>

          <span>
            {caption.length} / {maxCaptionLength}
          </span>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={[
          "rounded-xl border-2 border-dashed p-6",
          "text-center transition-colors",
          isDisabled
            ? "border-slate-200 bg-slate-100 opacity-60"
            : isDragging
              ? "border-blue-500 bg-blue-50"
              : "border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/30",
        ].join(" ")}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          multiple
          disabled={isDisabled}
          onChange={handleInputChange}
          className="hidden"
          aria-label="Select task attachments"
        />

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
          <UploadCloud size={26} />
        </div>

        <p className="mt-3 text-sm font-semibold text-slate-800">
          {isUploading || isSubmitting
            ? "Uploading attachments..."
            : isFull
              ? "Attachment limit reached"
              : isDragging
                ? "Drop your files here"
                : "Drag and drop files here"}
        </p>

        <p className="mt-1 text-xs text-slate-500">
          PNG, JPG, JPEG, WEBP and PDF
        </p>

        {meta && (
          <p className="mt-1 text-xs text-slate-500">
            Maximum{" "}
            {formatFileSize(meta.max_file_size)}
            {" per file"}
          </p>
        )}

        <button
          type="button"
          disabled={isDisabled}
          onClick={openFilePicker}
          className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Paperclip size={16} />
          Browse files
        </button>
      </div>

      {/* Local validation errors */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle
            size={18}
            className="mt-0.5 shrink-0"
          />

          <span>{error}</span>
        </div>
      )}

      {isFull && (
        <p className="text-xs text-amber-700">
          Delete an existing attachment before
          uploading additional files.
        </p>
      )}
    </div>
  );
}