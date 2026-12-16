"use client";

import { useMemo } from "react";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";

import type {
  DragEndEvent,
  CollisionDetection,
} from "@dnd-kit/core";

import type {
  Task,
  TaskStatus,
} from "@/services/taskService";

import TaskKanbanColumn from "./TaskKanbanColumn";

interface TaskKanbanBoardProps {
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

const TASK_STATUSES: TaskStatus[] = [
  "TODO",
  "IN_PROGRESS",
  "COMPLETED",
];

const collisionDetection: CollisionDetection = (args) => {
  if (args.pointerCoordinates) {
    return pointerWithin(args);
  }

  return closestCenter(args);
};

export default function TaskKanbanBoard({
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
}: TaskKanbanBoardProps) {
  // Configure drag-and-drop sensors.
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor)
  );

  // Group tasks according to their current status.
  const groupedTasks = useMemo(() => {
    const groups: Record<TaskStatus, Task[]> = {
      TODO: [],
      IN_PROGRESS: [],
      COMPLETED: [],
    };

    tasks.forEach((task) => {
      groups[task.status].push(task);
    });

    return groups;
  }, [tasks]);

  // Calculate board statistics.
  const totalTasks = tasks.length;
  const todoCount = groupedTasks.TODO.length;
  const inProgressCount = groupedTasks.IN_PROGRESS.length;
  const completedCount = groupedTasks.COMPLETED.length;

  const completionRate =
    totalTasks > 0
      ? Math.round((completedCount / totalTasks) * 100)
      : 0;

  // Validate and request a task status change.
  function handleStatusChange(
    taskId: string,
    newStatus: TaskStatus
  ) {
    if (disabled) {
      return;
    }

    if (!TASK_STATUSES.includes(newStatus)) {
      return;
    }

    const task = tasks.find(
      (item) => item.id === taskId
    );

    if (!task || !canEditTask(task)) {
      return;
    }

    if (task.status === newStatus) {
      return;
    }

    onStatusChange(taskId, newStatus);
  }

  // Handle a task being dropped into another column.
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;

    if (disabled || !over) {
      return;
    }

    const activeData = active.data.current;
    const overData = over.data.current;

    if (
      activeData?.type !== "task" ||
      overData?.type !== "column"
    ) {
      return;
    }

    const taskId = String(active.id);
    const newStatus = overData.status as TaskStatus;

    handleStatusChange(taskId, newStatus);
  }

  return (
    <div className="space-y-5">
      {/* Board statistics */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">
            Total Tasks
          </p>

          <p className="mt-2 text-2xl font-bold text-slate-900">
            {totalTasks}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">
            To Do
          </p>

          <p className="mt-2 text-2xl font-bold text-slate-600">
            {todoCount}
          </p>
        </div>

        <div className="rounded-xl border border-blue-100 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">
            In Progress
          </p>

          <p className="mt-2 text-2xl font-bold text-blue-600">
            {inProgressCount}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-100 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">
            Completed
          </p>

          <p className="mt-2 text-2xl font-bold text-emerald-600">
            {completedCount}
          </p>
        </div>
      </div>

      {/* Completion progress */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Task Completion Progress
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              {completedCount} of {totalTasks} tasks completed
            </p>
          </div>

          <span className="text-sm font-bold text-emerald-600">
            {completionRate}%
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Task completion progress"
          aria-valuenow={completionRate}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2.5 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{
              width: `${completionRate}%`,
            }}
          />
        </div>
      </div>

      {/* Board instructions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Kanban Board
          </h2>

          <p className="mt-1 text-xs text-slate-500">
            Drag tasks between columns or use the status
            dropdown to update their progress.
          </p>
        </div>

        {disabled && (
          <span
            role="status"
            className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700"
          >
            Updating tasks...
          </span>
        )}
      </div>

      {/* Kanban drag-and-drop context */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragEnd={handleDragEnd}
      >
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          {TASK_STATUSES.map((status) => (
            <TaskKanbanColumn
              key={status}
              status={status}
              tasks={groupedTasks[status]}
              disabled={disabled}
              canEditTask={canEditTask}
              canDeleteTask={canDeleteTask}
              canAssignToMe={canAssignToMe}
              onAssignToMe={onAssignToMe}
              getAssigneeName={getAssigneeName}
              onEdit={onEdit}
              onDelete={onDelete}
              onAddTask={onAddTask}
              onStatusChange={handleStatusChange}
            />
          ))}
        </div>
      </DndContext>
    </div>
  );
}
