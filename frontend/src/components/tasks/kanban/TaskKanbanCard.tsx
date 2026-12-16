"use client";

import { useEffect, useState } from "react";

import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
    CalendarDays,
    GripVertical,
    Pencil,
    Trash2,
    UserRound,
    UserPlus,
    AlertCircle,
} from "lucide-react";

import type {
    Task,
    TaskPriority,
    TaskStatus,
} from "@/services/taskService";

interface TaskKanbanCardProps {
    task: Task;
    canEdit: boolean;
    canDelete: boolean;
    canAssignToMe: boolean;
    onAssignToMe: (taskId: string) => void;
    assigneeName?: string;
    disabled?: boolean;
    onEdit: (task: Task) => void;
    onDelete: (taskId: string) => void;
    onStatusChange: (
        taskId: string,
        status: TaskStatus
    ) => void;
}

const PRIORITY_STYLES: Record<TaskPriority, string> = {
    LOW: "bg-emerald-50 text-emerald-700",
    MEDIUM: "bg-amber-50 text-amber-700",
    HIGH: "bg-red-50 text-red-700",
};

function getDescriptions(task: Task): string[] {
    const descriptions = Array.isArray(task.descriptions)
        ? task.descriptions
        : task.description
            ? [task.description]
            : [];

    return descriptions.filter(
        (description) => description.trim().length > 0
    );
}

export default function TaskKanbanCard({
    task,
    canEdit,
    canDelete,
    canAssignToMe,
    onAssignToMe,
    assigneeName,
    disabled = false,
    onEdit,
    onDelete,
    onStatusChange,
}: TaskKanbanCardProps) {
    const {
        attributes,
        listeners,
        setNodeRef,
        setActivatorNodeRef,
        transform,
        isDragging,
    } = useDraggable({
        id: task.id,
        disabled: disabled || !canEdit,
        data: {
            type: "task",
            taskId: task.id,
            status: task.status,
        },
    });

    const [currentTime, setCurrentTime] = useState(
        () => Date.now()
    );

    useEffect(() => {
        const intervalId = window.setInterval(() => {
            setCurrentTime(Date.now());
        }, 60000);

        return () => {
            window.clearInterval(intervalId);
        };
    }, []);

    const descriptions = getDescriptions(task);

    const dueDate = task.due_date
        ? new Date(task.due_date)
        : null;

    const hasValidDueDate =
        dueDate !== null &&
        !Number.isNaN(dueDate.getTime());

    const isOverdue =
        dueDate !== null &&
        hasValidDueDate &&
        dueDate.getTime() < currentTime &&
        task.status !== "COMPLETED";

    const style = {
        transform: CSS.Translate.toString(transform),
        zIndex: isDragging ? 50 : undefined,
    };

    return (
        <article
            ref={setNodeRef}
            style={style}
            className={`relative min-w-0 rounded-xl border bg-white p-4 shadow-sm ${isDragging
                ? "border-blue-400 opacity-80 shadow-xl"
                : "border-slate-200 hover:border-slate-300"
                }`}
        >
            {/* Card header */}
            <div className="mb-3 flex items-center justify-between gap-2">
                <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${PRIORITY_STYLES[task.priority]
                        }`}
                >
                    {task.priority}
                </span>

                {canEdit && (
                    <button
                        ref={setActivatorNodeRef}
                        type="button"
                        disabled={disabled}
                        {...attributes}
                        {...listeners}
                        title="Drag task"
                        aria-label={`Drag ${task.title}`}
                        className="touch-none cursor-grab rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-500 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <GripVertical size={19} />
                    </button>
                )}
            </div>

            {/* Task title */}
            <h3 className="break-words text-sm font-semibold leading-relaxed text-slate-900">
                {task.title}
            </h3>

            {/* Multiple task descriptions */}
            {descriptions.length > 0 ? (
                <div className="mt-3">
                    <ul className="max-h-36 list-disc space-y-1.5 overflow-y-auto pl-4 pr-1 text-xs leading-relaxed text-slate-600">
                        {descriptions.map((description, index) => (
                            <li
                                key={index}
                                className="whitespace-pre-wrap break-words"
                            >
                                {description}
                            </li>
                        ))}
                    </ul>

                    <p className="mt-2 text-xs font-medium text-slate-500">
                        {descriptions.length}{" "}
                        {descriptions.length === 1
                            ? "description"
                            : "descriptions"}
                    </p>
                </div>
            ) : (
                <p className="mt-2 text-xs text-slate-500">
                    No description
                </p>
            )}

            {/* Due date */}
            <div
                className={`mt-4 flex items-center gap-2 text-xs ${isOverdue
                    ? "font-medium text-red-600"
                    : "text-slate-600"
                    }`}
            >
                <CalendarDays size={15} />

                <span>
                    {hasValidDueDate
                        ? dueDate!.toLocaleDateString("en-PH", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                        })
                        : "No due date"}
                </span>
            </div>

            {/* Overdue indicator */}
            {isOverdue && (
                <div className="mt-2 flex items-center gap-1.5 rounded-md bg-red-50 px-2 py-1.5 text-xs font-medium text-red-700">
                    <AlertCircle size={14} />
                    Overdue
                </div>
            )}

            {/* Card footer */}
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex min-w-0 items-center gap-2">
                    <div className="shrink-0 rounded-full bg-slate-100 p-2 text-slate-600">
                        <UserRound size={14} />
                    </div>

                    <span
                        className="truncate text-xs text-slate-600"
                        title={
                            assigneeName ||
                            (task.assignee_id
                                ? "Assigned"
                                : "Unassigned")
                        }
                    >
                        {assigneeName ||
                            (task.assignee_id
                                ? "Assigned"
                                : "Unassigned")}
                    </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                    {canEdit && (
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onEdit(task)}
                            title="Edit task"
                            aria-label={`Edit ${task.title}`}
                            className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-40"
                        >
                            <Pencil size={16} />
                        </button>
                    )}

                    {canDelete && (
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onDelete(task.id)}
                            title="Delete task"
                            aria-label={`Delete ${task.title}`}
                            className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        >
                            <Trash2 size={16} />
                        </button>
                    )}

                    {!canEdit && !canDelete && (
                        <span className="text-xs text-slate-500">
                            View only
                        </span>
                    )}
                </div>
            </div>

            {canAssignToMe && (
                <button
                    type="button"
                    disabled={disabled || isDragging}
                    onClick={() => onAssignToMe(task.id)}
                    aria-label={`Assign ${task.title} to me`}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                >
                    <UserPlus size={15} />
                    Assign to Me
                </button>
            )}
        </article>
    );
}
