"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import axios from "axios";

import { taskAttachmentService } from "@/services/taskAttachmentService";

import {
  getAttachmentErrorMessage,
  validateAttachmentFile,
} from "@/lib/attachmentUtils";

import type {
  AttachmentUploadItem,
  TaskAttachment,
  TaskAttachmentListMeta,
} from "@/types/taskAttachment";

interface UseTaskAttachmentsOptions {
  taskId: string | null;
  enabled?: boolean;
  sessionKey?: string | null;
}

interface AttachmentState {
  attachments: TaskAttachment[];
  meta: TaskAttachmentListMeta | null;
  uploads: AttachmentUploadItem[];
  isLoading: boolean;
  isUploading: boolean;
  isMutating: boolean;
  error: string | null;
}

function createInitialState(): AttachmentState {
  return {
    attachments: [],
    meta: null,
    uploads: [],
    isLoading: false,
    isUploading: false,
    isMutating: false,
    error: null,
  };
}

export function useTaskAttachments({
  taskId,
  enabled = true,
  sessionKey = null,
}: UseTaskAttachmentsOptions) {
  const [state, setState] = useState<AttachmentState>(
    createInitialState
  );

  const stateRef = useRef(state);

  const generationRef = useRef(0);

  const loadSequenceRef = useRef(0);

  const loadControllerRef =
    useRef<AbortController | null>(null);

  const uploadControllersRef = useRef(
    new Map<string, AbortController>()
  );

  const mutationControllersRef = useRef(
    new Set<AbortController>()
  );

  const uploadingRef = useRef(false);

  const mutatingRef = useRef(false);

  /**
   * Keep the latest state available to asynchronous
   * operations without stale React closures.
   */
  const updateState = useCallback(
    (
      updater: (
        previous: AttachmentState
      ) => AttachmentState
    ) => {
      const nextState = updater(stateRef.current);

      stateRef.current = nextState;

      setState(nextState);
    },
    []
  );

  const isCurrentGeneration = useCallback(
    (generation: number): boolean => {
      return generationRef.current === generation;
    },
    []
  );

  /**
   * Cancel outstanding requests when the task
   * or authenticated session changes.
   */
  const abortAllRequests = useCallback(() => {
    loadControllerRef.current?.abort();

    loadControllerRef.current = null;

    for (
      const controller of
      uploadControllersRef.current.values()
    ) {
      controller.abort();
    }

    uploadControllersRef.current.clear();

    for (
      const controller of
      mutationControllersRef.current
    ) {
      controller.abort();
    }

    mutationControllersRef.current.clear();

    uploadingRef.current = false;

    mutatingRef.current = false;
  }, []);

  /**
   * Retrieve attachment metadata and server limits.
   */
  const refreshAttachments = useCallback(
    async (): Promise<boolean> => {
      if (!taskId || !enabled) {
        return false;
      }

      const generation = generationRef.current;

      const sequence = ++loadSequenceRef.current;

      loadControllerRef.current?.abort();

      const controller = new AbortController();

      loadControllerRef.current = controller;

      const isCurrentRequest = () =>
        isCurrentGeneration(generation) &&
        loadSequenceRef.current === sequence &&
        !controller.signal.aborted;

      updateState((previous) => ({
        ...previous,
        isLoading: true,
        error: null,
      }));

      try {
        const result =
          await taskAttachmentService.getAttachments(
            taskId,
            {
              signal: controller.signal,
            }
          );

        if (!isCurrentRequest()) {
          return false;
        }

        updateState((previous) => ({
          ...previous,
          attachments: result.attachments,
          meta: result.meta,
        }));

        return true;
      } catch (error) {
        if (
          axios.isCancel(error) ||
          !isCurrentRequest()
        ) {
          return false;
        }

        const message =
          await getAttachmentErrorMessage(error);

        if (isCurrentRequest()) {
          updateState((previous) => ({
            ...previous,
            error: message,
          }));
        }

        return false;
      } finally {
        if (isCurrentRequest()) {
          loadControllerRef.current = null;

          updateState((previous) => ({
            ...previous,
            isLoading: false,
          }));
        }
      }
    },
    [
      taskId,
      enabled,
      isCurrentGeneration,
      updateState,
    ]
  );

  /**
   * Reset state when changing tasks or sessions.
   */
  useEffect(() => {
    generationRef.current += 1;

    abortAllRequests();

    const generation = generationRef.current;

    queueMicrotask(() => {
      if (!isCurrentGeneration(generation)) {
        return;
      }

      updateState(() => createInitialState());

      if (taskId && enabled) {
        void refreshAttachments();
      }
    });

    return () => {
      generationRef.current += 1;

      abortAllRequests();
    };
  }, [
    taskId,
    enabled,
    sessionKey,
    abortAllRequests,
    isCurrentGeneration,
    refreshAttachments,
    updateState,
  ]);

  /**
   * Update an individual upload queue item.
   */
  const updateUpload = useCallback(
    (
      uploadId: string,
      changes: Partial<AttachmentUploadItem>
    ) => {
      updateState((previous) => ({
        ...previous,
        uploads: previous.uploads.map((item) =>
          item.id === uploadId
            ? { ...item, ...changes }
            : item
        ),
      }));
    },
    [updateState]
  );

  /**
   * Upload selected files sequentially.
   *
   * Sequential uploads simplify quota management
   * and prevent excessive simultaneous requests.
   */
  const uploadFiles = useCallback(
    async (
      files: File[],
      caption = ""
    ): Promise<void> => {
      if (
        !taskId ||
        !enabled ||
        uploadingRef.current ||
        mutatingRef.current ||
        files.length === 0
      ) {
        return;
      }

      const generation = generationRef.current;

      const meta = stateRef.current.meta;

      if (!meta) {
        updateState((previous) => ({
          ...previous,
          error: "Attachment limits are not available.",
        }));

        return;
      }

      const normalizedCaption = caption.trim();

      if (
        normalizedCaption.length >
        meta.max_caption_length
      ) {
        updateState((previous) => ({
          ...previous,
          error:
            `Caption cannot exceed ` +
            `${meta.max_caption_length} characters.`,
        }));

        return;
      }

      const items: AttachmentUploadItem[] =
        files.map((file) => ({
          id: crypto.randomUUID(),
          file,
          caption: normalizedCaption,
          progress: 0,
          status: "pending",
        }));

      uploadingRef.current = true;

      updateState((previous) => ({
        ...previous,
        isUploading: true,
        error: null,
        uploads: [...previous.uploads, ...items],
      }));

      let workingMeta = { ...meta };

      try {
        for (const item of items) {
          if (!isCurrentGeneration(generation)) {
            return;
          }

          const currentItem =
            stateRef.current.uploads.find(
              (upload) => upload.id === item.id
            );

          if (
            !currentItem ||
            currentItem.status === "cancelled"
          ) {
            continue;
          }

          const validationError =
            validateAttachmentFile(
              item.file,
              workingMeta
            );

          if (validationError) {
            updateUpload(item.id, {
              status: "failed",
              error: validationError,
            });

            continue;
          }

          const controller = new AbortController();

          uploadControllersRef.current.set(
            item.id,
            controller
          );

          updateUpload(item.id, {
            status: "uploading",
            progress: 0,
            error: undefined,
          });

          try {
            const attachment =
              await taskAttachmentService.uploadAttachment(
                taskId,
                {
                  file: item.file,
                  caption:
                    normalizedCaption || null,
                },
                {
                  signal: controller.signal,

                  onProgress: (progress) => {
                    if (
                      isCurrentGeneration(generation) &&
                      !controller.signal.aborted
                    ) {
                      updateUpload(item.id, {
                        progress,
                      });
                    }
                  },
                }
              );

            if (
              !isCurrentGeneration(generation)
            ) {
              return;
            }

            workingMeta = {
              ...workingMeta,
              total: workingMeta.total + 1,
              total_size:
                workingMeta.total_size +
                attachment.file_size,
            };

            updateUpload(item.id, {
              status: "completed",
              progress: 100,
              attachment,
            });
          } catch (error) {
            if (
              !isCurrentGeneration(generation)
            ) {
              return;
            }

            if (
              axios.isCancel(error) ||
              controller.signal.aborted
            ) {
              updateUpload(item.id, {
                status: "cancelled",
                error: undefined,
              });
            } else {
              const message =
                await getAttachmentErrorMessage(
                  error
                );

              if (
                !isCurrentGeneration(generation)
              ) {
                return;
              }

              updateUpload(item.id, {
                status: "failed",
                error: message,
              });
            }

            // A cancelled or failed request may
            // already have committed on the server.
            const refreshed =
              await refreshAttachments();

            if (
              !isCurrentGeneration(generation)
            ) {
              return;
            }

            if (
              !refreshed ||
              !stateRef.current.meta
            ) {
              updateState((previous) => ({
                ...previous,
                uploads: previous.uploads.map(
                  (upload) =>
                    upload.status === "pending"
                      ? {
                          ...upload,
                          status: "cancelled",
                          error:
                            "Upload queue stopped because attachment limits could not be refreshed.",
                        }
                      : upload
                ),
              }));

              break;
            }

            workingMeta = {
              ...stateRef.current.meta,
            };
          } finally {
            uploadControllersRef.current.delete(
              item.id
            );
          }
        }
      } finally {
        if (isCurrentGeneration(generation)) {
          await refreshAttachments();

          if (isCurrentGeneration(generation)) {
            uploadingRef.current = false;

            updateState((previous) => ({
              ...previous,
              isUploading: false,
            }));
          }
        }
      }
    },
    [
      taskId,
      enabled,
      isCurrentGeneration,
      refreshAttachments,
      updateState,
      updateUpload,
    ]
  );

  /**
   * Cancel a pending or active upload.
   */
  const cancelUpload = useCallback(
    (uploadId: string) => {
      const item = stateRef.current.uploads.find(
        (upload) => upload.id === uploadId
      );

      if (
        !item ||
        (
          item.status !== "pending" &&
          item.status !== "uploading"
        )
      ) {
        return;
      }

      uploadControllersRef.current
        .get(uploadId)
        ?.abort();

      updateUpload(uploadId, {
        status: "cancelled",
        error: undefined,
      });
    },
    [updateUpload]
  );

  /**
   * Cancel all pending and active uploads.
   */
  const cancelAllUploads = useCallback(() => {
    for (
      const item of stateRef.current.uploads
    ) {
      if (
        item.status === "pending" ||
        item.status === "uploading"
      ) {
        cancelUpload(item.id);
      }
    }
  }, [cancelUpload]);

  /**
   * Remove finished upload items from the UI.
   */
  const clearFinishedUploads = useCallback(() => {
    updateState((previous) => ({
      ...previous,
      uploads: previous.uploads.filter(
        (item) =>
          item.status === "pending" ||
          item.status === "uploading"
      ),
    }));
  }, [updateState]);

  /**
   * Execute a caption or deletion mutation.
   */
  const executeMutation = useCallback(
    async (
      operation: (
        signal: AbortSignal
      ) => Promise<unknown>
    ): Promise<boolean> => {
      if (
        !taskId ||
        !enabled ||
        mutatingRef.current ||
        uploadingRef.current
      ) {
        return false;
      }

      const generation = generationRef.current;

      const controller = new AbortController();

      mutationControllersRef.current.add(
        controller
      );

      mutatingRef.current = true;

      updateState((previous) => ({
        ...previous,
        isMutating: true,
        error: null,
      }));

      try {
        await operation(controller.signal);

        if (!isCurrentGeneration(generation)) {
          return false;
        }

        await refreshAttachments();

        return isCurrentGeneration(generation);
      } catch (error) {
        if (
          axios.isCancel(error) ||
          !isCurrentGeneration(generation)
        ) {
          return false;
        }

        const message =
          await getAttachmentErrorMessage(error);

        if (!isCurrentGeneration(generation)) {
          return false;
        }

        // Refresh in case the server committed
        // before the connection failed.
        await refreshAttachments();

        if (isCurrentGeneration(generation)) {
          updateState((previous) => ({
            ...previous,
            error: message,
          }));
        }

        return false;
      } finally {
        mutationControllersRef.current.delete(
          controller
        );

        if (isCurrentGeneration(generation)) {
          mutatingRef.current = false;

          updateState((previous) => ({
            ...previous,
            isMutating: false,
          }));
        }
      }
    },
    [
      taskId,
      enabled,
      isCurrentGeneration,
      refreshAttachments,
      updateState,
    ]
  );

  /**
   * Update an attachment caption.
   */
  const updateCaption = useCallback(
    async (
      attachmentId: string,
      caption: string
    ): Promise<boolean> => {
      if (!taskId || !enabled) {
        return false;
      }

      const meta = stateRef.current.meta;

      const normalizedCaption = caption.trim();

      if (!meta) {
        return false;
      }

      if (
        normalizedCaption.length >
        meta.max_caption_length
      ) {
        updateState((previous) => ({
          ...previous,
          error:
            `Caption cannot exceed ` +
            `${meta.max_caption_length} characters.`,
        }));

        return false;
      }

      return executeMutation((signal) =>
        taskAttachmentService.updateAttachment(
          taskId,
          attachmentId,
          {
            caption: normalizedCaption || null,
          },
          { signal }
        )
      );
    },
    [
      taskId,
      enabled,
      executeMutation,
      updateState,
    ]
  );

  /**
   * Delete an attachment.
   */
  const deleteAttachment = useCallback(
    async (
      attachmentId: string
    ): Promise<boolean> => {
      if (!taskId || !enabled) {
        return false;
      }

      return executeMutation((signal) =>
        taskAttachmentService.deleteAttachment(
          taskId,
          attachmentId,
          { signal }
        )
      );
    },
    [taskId, enabled, executeMutation]
  );

  /**
   * Retrieve authenticated attachment content.
   *
   * The caller is responsible for creating and
   * revoking any browser object URL.
   */
  const downloadAttachment = useCallback(
    async (
      attachmentId: string
    ): Promise<Blob | null> => {
      if (!taskId || !enabled) {
        return null;
      }

      const generation = generationRef.current;

      const controller = new AbortController();

      mutationControllersRef.current.add(
        controller
      );

      try {
        const blob =
          await taskAttachmentService.downloadAttachment(
            taskId,
            attachmentId,
            {
              signal: controller.signal,
            }
          );

        if (!isCurrentGeneration(generation)) {
          return null;
        }

        return blob;
      } catch (error) {
        if (
          axios.isCancel(error) ||
          !isCurrentGeneration(generation)
        ) {
          return null;
        }

        const message =
          await getAttachmentErrorMessage(error);

        if (isCurrentGeneration(generation)) {
          updateState((previous) => ({
            ...previous,
            error: message,
          }));
        }

        return null;
      } finally {
        mutationControllersRef.current.delete(
          controller
        );
      }
    },
    [
      taskId,
      enabled,
      isCurrentGeneration,
      updateState,
    ]
  );

  const clearError = useCallback(() => {
    updateState((previous) => ({
      ...previous,
      error: null,
    }));
  }, [updateState]);

  return {
    attachments: state.attachments,
    meta: state.meta,
    uploads: state.uploads,

    isLoading: state.isLoading,
    isUploading: state.isUploading,
    isMutating: state.isMutating,

    error: state.error,

    refreshAttachments,
    uploadFiles,
    cancelUpload,
    cancelAllUploads,
    clearFinishedUploads,

    updateCaption,
    deleteAttachment,
    downloadAttachment,
    clearError,
  };
}