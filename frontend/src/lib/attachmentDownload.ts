import type {
  TaskAttachment,
} from "@/types/taskAttachment";

import {
  isImageAttachment,
} from "@/lib/attachmentUtils";

/**
 * Validate downloaded content against the
 * attachment metadata returned by the backend.
 */
export function validateAttachmentBlob(
  blob: Blob,
  attachment: TaskAttachment
): void {
  if (!(blob instanceof Blob)) {
    throw new Error(
      "Invalid attachment response."
    );
  }

  if (blob.size <= 0) {
    throw new Error(
      "The downloaded attachment is empty."
    );
  }

  if (blob.size !== attachment.file_size) {
    throw new Error(
      "The downloaded file size does not match " +
      "the attachment metadata."
    );
  }

  const contentType = blob.type
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== attachment.content_type) {
    throw new Error(
      "The downloaded file type does not match " +
      "the attachment metadata."
    );
  }
}

/**
 * Sanitize the suggested download filename.
 */
export function sanitizeDownloadFileName(
  fileName: string
): string {
  const sanitized = fileName
    .replace(/[<>:"/\\|?*]/g, "_")
    .replace(/\p{Cc}/gu, "_")
    .trim()
    .replace(/[. ]+$/g, "");

  if (
    !sanitized ||
    sanitized === "." ||
    sanitized === ".."
  ) {
    return "attachment";
  }

  const baseName = sanitized.split(".")[0];

  const reservedWindowsName =
    /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

  if (reservedWindowsName.test(baseName)) {
    return `_${sanitized}`;
  }

  return sanitized;
}

/**
 * Trigger a browser download using a
 * temporary object URL.
 */
export function downloadAttachmentBlob(
  blob: Blob,
  attachment: TaskAttachment
): void {
  validateAttachmentBlob(blob, attachment);

  const objectUrl = URL.createObjectURL(blob);

  const anchor = document.createElement("a");

  try {
    anchor.href = objectUrl;

    anchor.download =
      sanitizeDownloadFileName(
        attachment.file_name
      );

    anchor.style.display = "none";

    document.body.appendChild(anchor);

    anchor.click();
  } finally {
    anchor.remove();

    // Allow the browser time to start downloading
    // before releasing the object URL.
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 30000);
  }
}

/**
 * Create a temporary preview URL for
 * supported image attachments only.
 */
export function createImagePreviewUrl(
  blob: Blob,
  attachment: TaskAttachment
): string {
  validateAttachmentBlob(blob, attachment);

  if (
    !isImageAttachment(
      attachment.content_type
    )
  ) {
    throw new Error(
      "Inline preview is not supported " +
      "for this attachment type."
    );
  }

  return URL.createObjectURL(blob);
}

/**
 * Release an existing preview URL.
 */
export function revokeAttachmentPreviewUrl(
  objectUrl: string | null | undefined
): void {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
  }
}