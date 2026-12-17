
"use client";

import { useCallback, useRef, useState } from "react";

import {
  validateAttachmentFile,
} from "@/lib/attachmentUtils";

import type {
  TaskAttachmentListMeta,
} from "@/types/taskAttachment";

export interface PendingTaskAttachment {
  id: string;
  file: File;
  caption: string;
}

export const PENDING_ATTACHMENT_LIMITS = {
  max_files: 10,
  max_file_size: 10 * 1024 * 1024,
  max_total_size: 100 * 1024 * 1024,
  max_caption_length: 500,
} as const;

function buildMeta(
  attachments: PendingTaskAttachment[]
): TaskAttachmentListMeta {
  return {
    total: attachments.length,
    total_size: attachments.reduce(
      (total, attachment) =>
        total + attachment.file.size,
      0
    ),
    ...PENDING_ATTACHMENT_LIMITS,
  };
}

export function usePendingTaskAttachments() {
  const [attachments, setAttachments] =
    useState<PendingTaskAttachment[]>([]);

  const [error, setError] = useState("");

  const attachmentsRef =
    useRef<PendingTaskAttachment[]>([]);

  const lockedRef = useRef(false);

  const updateAttachments = useCallback(
    (next: PendingTaskAttachment[]) => {
      attachmentsRef.current = next;
      setAttachments(next);
    },
    []
  );

  const addFiles = useCallback(
    async (
      files: File[],
      caption = ""
    ): Promise<void> => {
      if (
        lockedRef.current ||
        files.length === 0
      ) {
        return;
      }

      setError("");

      const normalizedCaption = caption.trim();

      if (
        normalizedCaption.length >
        PENDING_ATTACHMENT_LIMITS.max_caption_length
      ) {
        setError("Attachment caption is too long.");
        return;
      }

      if (normalizedCaption.includes("\0")) {
        setError("Attachment caption contains invalid characters.");
        return;
      }

      const current = attachmentsRef.current;

      const next = [...current];

      const errors: string[] = [];

      for (const file of files) {
        const validationError =
          validateAttachmentFile(
            file,
            buildMeta(next)
          );

        if (validationError) {
          errors.push(
            `${file.name}: ${validationError}`
          );

          continue;
        }

        const isDuplicate = next.some(
          (attachment) =>
            attachment.file.name === file.name &&
            attachment.file.size === file.size &&
            attachment.file.type === file.type &&
            attachment.file.lastModified ===
              file.lastModified
        );

        if (isDuplicate) {
          errors.push(
            `${file.name}: File already selected.`
          );

          continue;
        }

        next.push({
          id: crypto.randomUUID(),
          file,
          caption: normalizedCaption,
        });
      }

      updateAttachments(next);

      if (errors.length > 0) {
        setError(errors.join("\n"));
      }
    },
    [updateAttachments]
  );

  const removeAttachment = useCallback(
    (id: string) => {
      if (lockedRef.current) return;

      updateAttachments(
        attachmentsRef.current.filter(
          (attachment) => attachment.id !== id
        )
      );

      setError("");
    },
    [updateAttachments]
  );

  const updateCaption = useCallback(
    (id: string, caption: string) => {
      if (lockedRef.current) return;

      if (
        caption.length >
        PENDING_ATTACHMENT_LIMITS.max_caption_length
      ) {
        setError("Attachment caption is too long.");
        return;
      }

      if (caption.includes("\0")) {
        setError("Attachment caption contains invalid characters.");
        return;
      }

      updateAttachments(
        attachmentsRef.current.map(
          (attachment) =>
            attachment.id === id
              ? { ...attachment, caption }
              : attachment
        )
      );

      setError("");
    },
    [updateAttachments]
  );

  const getSnapshot = useCallback(
    (): PendingTaskAttachment[] => {
      return attachmentsRef.current.map(
        (attachment) => ({
          ...attachment,
          caption: attachment.caption.trim(),
        })
      );
    },
    []
  );

  const setLocked = useCallback(
    (locked: boolean) => {
      lockedRef.current = locked;
    },
    []
  );

  const clearAttachments = useCallback(() => {
    if (lockedRef.current) return;

    updateAttachments([]);
    setError("");
  }, [updateAttachments]);

  const clearError = useCallback(() => {
    setError("");
  }, []);

  return {
    attachments,
    meta: buildMeta(attachments),
    error,
    addFiles,
    removeAttachment,
    updateCaption,
    getSnapshot,
    setLocked,
    clearAttachments,
    clearError,
  };
}
