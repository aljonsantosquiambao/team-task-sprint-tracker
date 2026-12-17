"use client";

import { useDroppable } from "@dnd-kit/core";
import {
  Plus,
  Circle,
  Clock,
  CheckCircle2,
  Inbox,
} from "lucide-react";

import type {
  Task,
  TaskStatus,
} from "@/services/taskService";

import TaskKanbanCard from "./TaskKanbanCard";

interface TaskKanbanColumnProps {
  status: TaskStatus;
  tasks: Task[];
  disabled?: boolean;
  canEditTask: (task: Task) => boolean;
  canDeleteTask: (task: Task) => boolean;
  canAssignToMe: (task: Task) => boolean;
  onAssignToMe: (taskId: string) => void;
  getAssigneeName: (task: Task) => string | undefined;
  onEdit: (task: Task) => void;
  onDelete: (taskId: string) => void;
  onAddTask: (status: TaskStatus) => void;
  onStatusChange: (
    taskId: string,
    status: TaskStatus
  ) => void;
}

const COLUMN_CONFIG = {
  TODO: {
    title: "To Do",
    description: "Tasks waiting to be started",
    icon: Circle,
    accent: "bg-slate-400",
    iconColor: "text-slate-500",
    counter: "bg-slate-200 text-slate-700",
  },
  IN_PROGRESS: {
    title: "In Progress",
    description: "Tasks currently being worked on",
    icon: Clock,
    accent: "bg-blue-500",
    iconColor: "text-blue-600",
    counter: "bg-blue-100 text-blue-700",
  },
  COMPLETED: {
    title: "Completed",
    description: "Successfully completed tasks",
    icon: CheckCircle2,
    accent: "bg-emerald-500",
    iconColor: "text-emerald-600",
    counter: "bg-emerald-100 text-emerald-700",
  },
} as const;

export default function TaskKanbanColumn({
  status,
  tasks,
  disabled = false,
  canEditTask,
  canDeleteTask,
  canAssignToMe,
  onAssignToMe,
  getAssigneeName,
  onEdit,
  onDelete,
  onAddTask,
  onStatusChange,
}: TaskKanbanColumnProps) {
  const config = COLUMN_CONFIG[status];
  const StatusIcon = config.icon;

  const { setNodeRef, isOver } = useDroppable({
    id: `column-${status}`,
    disabled,
    data: {
      type: "column",
      status,
    },
  });

  return (
    <section
      ref={setNodeRef}
      aria-label={`${config.title} tasks`}
      className={`flex min-h-[420px] min-w-0 flex-col rounded-xl border transition-colors ${
        isOver && !disabled
          ? "border-blue-400 bg-blue-50 ring-2 ring-blue-100"
          : "border-slate-200 bg-slate-50"
      }`}
    >
      {/* Column accent */}
      <div
        className={`h-1.5 shrink-0 rounded-t-xl ${config.accent}`}
      />

      {/* Column header */}
      <div className="border-b border-slate-200 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <StatusIcon
              size={19}
              className={`shrink-0 ${config.iconColor}`}
            />

            <h2 className="text-sm font-semibold text-slate-900">
              {config.title}
            </h2>

            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${config.counter}`}
            >
              {tasks.length}
            </span>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onAddTask(status)}
            title={`Add task to ${config.title}`}
            aria-label={`Add task to ${config.title}`}
            className="shrink-0 rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={19} />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-500">
          {config.description}
        </p>
      </div>

      {/* Column tasks */}
      <div className="flex flex-1 flex-col gap-3 p-3">
        {tasks.length === 0 ? (
          <div
            className={`flex min-h-[180px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center ${
              isOver && !disabled
                ? "border-blue-400 bg-blue-100/50"
                : "border-slate-300 bg-white/50"
            }`}
          >
            <div className="rounded-full bg-slate-100 p-3">
              <Inbox
                size={24}
                className="text-slate-400"
              />
            </div>

            <p className="mt-3 text-sm font-medium text-slate-600">
              {isOver && !disabled
                ? "Drop task here"
                : "No tasks yet"}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Drag a task here or create a new one.
            </p>
          </div>
        ) : (
          tasks.map((task) => (
            <TaskKanbanCard
              key={task.id}
              task={task}
              disabled={disabled}
              canEdit={canEditTask(task)}
              canDelete={canDeleteTask(task)}
              canAssignToMe={canAssignToMe(task)}
              onAssignToMe={onAssignToMe}
              assigneeName={getAssigneeName(task)}
              onEdit={onEdit}
              onDelete={onDelete}
              onStatusChange={onStatusChange}
            />
          ))
        )}

        {/* Quick add task */}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onAddTask(status)}
          className="mt-1 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white/60 px-4 py-3 text-sm font-medium text-slate-600 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus size={17} />
          Add Task
        </button>
      </div>
    </section>
  );
}
