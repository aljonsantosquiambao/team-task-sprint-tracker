"use client";

import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";

import {
    AlertCircle,
    Paperclip,
    ShieldAlert,
    X,
} from "lucide-react";

import AttachmentDropzone from "./AttachmentDropzone";
import AttachmentUploadProgress from "./AttachmentUploadProgress";
import AttachmentList from "./AttachmentList";
import AttachmentPreviewModal from "./AttachmentPreviewModal";

import { useTaskAttachments } from "@/hooks/useTaskAttachments";

import {
    getAttachmentPermissions,
    isImageAttachment,
    isPdfAttachment,
} from "@/lib/attachmentUtils";

import {
    createImagePreviewUrl,
    downloadAttachmentBlob,
    revokeAttachmentPreviewUrl,
} from "@/lib/attachmentDownload";

import type { User } from "@/types/auth";

import type { Task } from "@/services/taskService";

import type {
    AttachmentPreview,
    TaskAttachment,
} from "@/types/taskAttachment";

interface TaskAttachmentsProps {
  task: Task;
  currentUser: User | null;
  disabled?: boolean;
  onBusyChange?: (isBusy: boolean) => void;
}

interface AttachmentPanelProps {
  task: Task;
  currentUser: User;
  disabled: boolean;
  onBusyChange?: (isBusy: boolean) => void;
}

/**
 * Internal attachment panel.
 *
 * This component is remounted when the task
 * or authenticated user changes.
 */
function AttachmentPanel({
  task,
  currentUser,
  disabled,
  onBusyChange,
}: AttachmentPanelProps) {
    const permissions = getAttachmentPermissions(
        currentUser,
        task
    );

    const {
        attachments,
        meta,
        uploads,
        isLoading,
        isUploading,
        isMutating,
        error,
        refreshAttachments,
        uploadFiles,
        cancelUpload,
        cancelAllUploads,
        clearFinishedUploads,
        updateCaption,
        deleteAttachment,
        downloadAttachment,
        clearError,
    } = useTaskAttachments({
        taskId: task.id,
        enabled: permissions.canView,
        sessionKey: currentUser.id,
    });

    const [preview, setPreview] =
        useState<AttachmentPreview | null>(null);

    const [actionError, setActionError] =
        useState<string | null>(null);

    const [isTransferring, setIsTransferring] =
        useState(false);

    const transferRef = useRef(false);

    const previewUrlRef =
        useRef<string | null>(null);

    const previewSequenceRef = useRef(0);

    const mountedRef = useRef(false);

    /**
     * Release any currently allocated preview URL.
     */
    const releasePreviewUrl = useCallback(() => {
        revokeAttachmentPreviewUrl(
            previewUrlRef.current
        );

        previewUrlRef.current = null;
    }, []);

    /**
     * Invalidate outstanding preview operations
     * and release resources when unmounting.
     */
    useLayoutEffect(() => {
        mountedRef.current = true;

        return () => {
            mountedRef.current = false;

            previewSequenceRef.current += 1;

            releasePreviewUrl();
        };
    }, [releasePreviewUrl]);

    /**
     * Close the active preview.
     */
    const closePreview = useCallback(() => {
        previewSequenceRef.current += 1;

        releasePreviewUrl();

        setPreview(null);
    }, [releasePreviewUrl]);

    /**
     * Retrieve an attachment for preview.
     *
     * Images are downloaded through the
     * authenticated attachment API.
     *
     * PDFs display document information only.
     */
    const handlePreview = useCallback(
        async (
            attachment: TaskAttachment
        ): Promise<void> => {
            if (
                disabled ||
                transferRef.current ||
                isLoading ||
                isUploading ||
                isMutating ||
                !permissions.canView ||
                attachment.task_id !== task.id ||
                !mountedRef.current
            ) {
                return;
            }

            const sequence =
                ++previewSequenceRef.current;

            releasePreviewUrl();

            setPreview(null);

            setActionError(null);

            clearError();

            const isCurrentPreview = () =>
                mountedRef.current &&
                previewSequenceRef.current === sequence;

            transferRef.current = true;
            setIsTransferring(true);

            try {
                if (
                    isPdfAttachment(
                        attachment.content_type
                    )
                ) {
                    if (isCurrentPreview()) {
                        setPreview({
                            attachment,
                            objectUrl: null,
                        });
                    }

                    return;
                }

                if (
                    !isImageAttachment(
                        attachment.content_type
                    )
                ) {
                    throw new Error(
                        "Preview is unavailable for this file type."
                    );
                }

                const blob = await downloadAttachment(
                    attachment.id
                );

                if (!isCurrentPreview()) {
                    return;
                }

                if (!blob) {
                    throw new Error(
                        "Unable to retrieve the attachment preview."
                    );
                }

                const objectUrl = createImagePreviewUrl(
                    blob,
                    attachment
                );

                if (!isCurrentPreview()) {
                    revokeAttachmentPreviewUrl(objectUrl);

                    return;
                }

                previewUrlRef.current = objectUrl;

                setPreview({
                    attachment,
                    objectUrl,
                });
            } catch (error) {
                if (isCurrentPreview()) {
                    releasePreviewUrl();

                    setActionError(
                        error instanceof Error
                            ? error.message
                            : "Unable to preview the attachment."
                    );
                }
            } finally {
                transferRef.current = false;

                if (mountedRef.current) {
                    setIsTransferring(false);
                }
            }
        },
        [
            disabled,
            isLoading,
            isUploading,
            isMutating,
            permissions.canView,
            task.id,
            releasePreviewUrl,
            clearError,
            downloadAttachment,
        ]
    );

    /**
     * Download an attachment using an
     * authenticated API request.
     */
    const handleDownload = useCallback(
        async (
            attachment: TaskAttachment
        ): Promise<void> => {
            if (
                disabled ||
                transferRef.current ||
                isLoading ||
                isUploading ||
                isMutating ||
                !permissions.canDownload ||
                attachment.task_id !== task.id ||
                !mountedRef.current
            ) {
                throw new Error(
                    "Attachment download is unavailable."
                );
            }

            setActionError(null);

            clearError();

            transferRef.current = true;

            setIsTransferring(true);

            try {
                const blob = await downloadAttachment(
                    attachment.id
                );

                if (!mountedRef.current) {
                    return;
                }

                if (!blob) {
                    throw new Error(
                        "Unable to retrieve the attachment."
                    );
                }

                downloadAttachmentBlob(
                    blob,
                    attachment
                );
            } catch (error) {
                if (mountedRef.current) {
                    setActionError(
                        error instanceof Error
                            ? error.message
                            : "Unable to download the attachment."
                    );
                }

                throw error;
            } finally {
                transferRef.current = false;

                if (mountedRef.current) {
                    setIsTransferring(false);
                }
            }
        },
        [
            disabled,
            isLoading,
            isUploading,
            isMutating,
            permissions.canDownload,
            task.id,
            clearError,
            downloadAttachment,
        ]
    );

    /**
     * Upload files through the attachment hook.
     */
    const handleFilesSelected = useCallback(
        async (
            files: File[],
            caption: string
        ): Promise<void> => {
            if (
                disabled ||
                transferRef.current ||
                isLoading ||
                isUploading ||
                isMutating ||
                !permissions.canUpload ||
                !mountedRef.current
            ) {
                return;
            }

            setActionError(null);

            await uploadFiles(files, caption);
        },
        [
            disabled,
            isLoading,
            isUploading,
            isMutating,
            permissions.canUpload,
            uploadFiles,
        ]
    );

    /**
     * Update an attachment caption after
     * checking frontend ownership permissions.
     */
    const handleUpdateCaption = useCallback(
        async (
            attachmentId: string,
            caption: string
        ): Promise<boolean> => {
            if (disabled || transferRef.current || isLoading || isUploading || isMutating || !mountedRef.current) {
                return false;
            }

            const attachment = attachments.find(
                (item) => item.id === attachmentId
            );

            if (!attachment) {
                return false;
            }

            const attachmentPermissions =
                getAttachmentPermissions(
                    currentUser,
                    task,
                    attachment
                );

            if (!attachmentPermissions.canEdit) {
                return false;
            }

            setActionError(null);

            return updateCaption(
                attachmentId,
                caption
            );
        },
        [
            disabled,
            isLoading,
            isUploading,
            isMutating,
            attachments,
            currentUser,
            task,
            updateCaption,
        ]
    );

    /**
     * Delete an attachment after checking
     * frontend ownership permissions.
     */
    const handleDelete = useCallback(
        async (
            attachmentId: string
        ): Promise<boolean> => {
            if (disabled || transferRef.current || isLoading || isUploading || isMutating || !mountedRef.current) {
                return false;
            }

            const attachment = attachments.find(
                (item) => item.id === attachmentId
            );

            if (!attachment) {
                return false;
            }

            const attachmentPermissions =
                getAttachmentPermissions(
                    currentUser,
                    task,
                    attachment
                );

            if (!attachmentPermissions.canDelete) {
                return false;
            }

            setActionError(null);

            if (
                preview?.attachment.id === attachmentId
            ) {
                closePreview();
            }

            return deleteAttachment(attachmentId);
        },
        [
            disabled,
            isLoading,
            isUploading,
            isMutating,
            attachments,
            currentUser,
            task,
            preview,
            closePreview,
            deleteAttachment,
        ]
    );

    const isAttachmentOperationActive =
        isUploading || isMutating || isTransferring;

    const isBusy =
        disabled || isLoading || isAttachmentOperationActive;

    useEffect(() => {
        onBusyChange?.(isAttachmentOperationActive);
    }, [isAttachmentOperationActive, onBusyChange]);

    useEffect(() => {
        return () => onBusyChange?.(false);
    }, [onBusyChange]);

    const activePreviewAttachment = preview
        ? attachments.find(
            (attachment) =>
                attachment.id === preview.attachment.id
        )
        : undefined;

    useLayoutEffect(() => {
        if (!preview || activePreviewAttachment) {
            return;
        }

        const sequence = ++previewSequenceRef.current;

        releasePreviewUrl();

        let cancelled = false;

        queueMicrotask(() => {
            if (
                !cancelled &&
                mountedRef.current &&
                previewSequenceRef.current === sequence
            ) {
                setPreview(null);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [
        preview,
        activePreviewAttachment,
        releasePreviewUrl,
    ]);

    return (
        <section
            aria-label="Task attachment management"
            className="space-y-5 border-t border-slate-200 pt-5"
        >
            {/* Section header */}
            <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                    <Paperclip size={21} />
                </div>

                <div>
                    <h2 className="text-base font-semibold text-slate-900">
                        Task attachments
                    </h2>

                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                        Upload and manage files associated
                        with this task.
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                        Attachment changes are saved
                        independently of task changes.
                    </p>
                </div>
            </div>

            {/* Preview and download errors */}
            {actionError && (
                <div
                    role="alert"
                    className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3"
                >
                    <AlertCircle
                        size={18}
                        className="mt-0.5 shrink-0 text-red-600"
                    />

                    <p className="flex-1 break-words text-sm text-red-700">
                        {actionError}
                    </p>

                    <button
                        type="button"
                        onClick={() =>
                            setActionError(null)
                        }
                        aria-label="Dismiss attachment action error"
                        className="rounded p-1 text-red-500 hover:bg-red-100"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            {/* File upload */}
            {permissions.canUpload && (
                <AttachmentDropzone
                    meta={meta}
                    disabled={isBusy}
                    isUploading={isUploading}
                    onFilesSelected={handleFilesSelected}
                />
            )}

            {/* Upload queue */}
            <AttachmentUploadProgress
                uploads={uploads}
                isUploading={isUploading}
                onCancel={cancelUpload}
                onCancelAll={cancelAllUploads}
                onClearFinished={clearFinishedUploads}
            />

            {/* Existing attachments */}
            <AttachmentList
                attachments={attachments}
                meta={meta}
                currentUserId={currentUser.id}
                isAdmin={currentUser.role === "ADMIN"}
                isLoading={isLoading}
                isUploading={isUploading}
                isMutating={isMutating}
                error={error}
                disabled={disabled || isTransferring}
                onRefresh={refreshAttachments}
                onClearError={clearError}
                onPreview={handlePreview}
                onDownload={handleDownload}
                onUpdateCaption={handleUpdateCaption}
                onDelete={handleDelete}
            />

            {/* Attachment preview */}
            {preview && activePreviewAttachment && (
                <AttachmentPreviewModal
                    key={activePreviewAttachment.id}
                    attachment={activePreviewAttachment}
                    objectUrl={preview.objectUrl}
                    onClose={closePreview}
                    onDownload={handleDownload}
                />
            )}
        </section>
    );
}

/**
 * Public attachment management component.
 *
 * Enforces frontend access restrictions and
 * isolates component state between tasks/users.
 */
export default function TaskAttachments({
    task,
    currentUser,
    disabled = false,
    onBusyChange,
}: TaskAttachmentsProps) {
    if (!currentUser) {
        return null;
    }

    const permissions = getAttachmentPermissions(
        currentUser,
        task
    );

    if (!permissions.canView) {
        return (
            <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <ShieldAlert
                    size={20}
                    className="shrink-0 text-slate-500"
                />

                <div>
                    <p className="text-sm font-medium text-slate-700">
                        Attachments unavailable
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                        You do not have permission to
                        access attachments for this task.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <AttachmentPanel
            key={`${currentUser.id}:${task.id}`}
            task={task}
            currentUser={currentUser}
            disabled={disabled}
            onBusyChange={onBusyChange}
        />
    );
}
