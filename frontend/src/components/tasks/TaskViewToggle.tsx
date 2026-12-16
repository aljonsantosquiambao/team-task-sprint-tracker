
"use client";

import {
  List,
  Columns3,
} from "lucide-react";

export type TaskViewMode = "list" | "kanban";

interface TaskViewToggleProps {
  value: TaskViewMode;
  onChange: (view: TaskViewMode) => void;
  disabled?: boolean;
}

export default function TaskViewToggle({
  value,
  onChange,
  disabled = false,
}: TaskViewToggleProps) {
  const views = [
    {
      value: "list" as const,
      label: "List View",
      icon: List,
    },
    {
      value: "kanban" as const,
      label: "Kanban Board",
      icon: Columns3,
    },
  ];

  return (
    <div
      role="group"
      aria-label="Task view mode"
      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1"
    >
      {views.map((view) => {
        const Icon = view.icon;
        const isActive = value === view.value;

        return (
          <button
            key={view.value}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            onClick={() => {
              if (!isActive && !disabled) {
                onChange(view.value);
              }
            }}
            className={`flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 ${
              isActive
                ? "bg-white text-blue-700 shadow-sm"
                : "text-slate-600 hover:bg-slate-200 hover:text-slate-900"
            }`}
          >
            <Icon size={17} aria-hidden="true" />

            <span>{view.label}</span>
          </button>
        );
      })}
    </div>
  );
}
