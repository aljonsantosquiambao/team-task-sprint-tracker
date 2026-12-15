
"use client";

import { useId } from "react";
import { Plus, Trash2 } from "lucide-react";

export const MAX_TASK_DESCRIPTIONS = 100;
export const MAX_DESCRIPTION_LENGTH = 10000;

interface TaskDescriptionFieldsProps {
  descriptions: string[];
  onChange: (descriptions: string[]) => void;
  disabled?: boolean;
}

export function validateTaskDescriptions(
  descriptions: string[]
): string | null {
  if (descriptions.length > MAX_TASK_DESCRIPTIONS) {
    return `A task can contain a maximum of ${MAX_TASK_DESCRIPTIONS} descriptions.`;
  }

  for (let index = 0; index < descriptions.length; index++) {
    const description = descriptions[index].trim();

    if (!description) {
      return `Description ${index + 1} cannot be empty. Enter a description or remove the field.`;
    }

    if (
      Array.from(description).length >
      MAX_DESCRIPTION_LENGTH
    ) {
      return `Description ${index + 1} must not exceed ${MAX_DESCRIPTION_LENGTH.toLocaleString()} characters.`;
    }
  }

  return null;
}

export function normalizeTaskDescriptions(
  descriptions: string[]
): string[] {
  return descriptions.map((description) =>
    description.trim()
  );
}

export default function TaskDescriptionFields({
  descriptions,
  onChange,
  disabled = false,
}: TaskDescriptionFieldsProps) {
  const fieldId = useId();

  function handleAddDescription() {
    if (
      disabled ||
      descriptions.length >= MAX_TASK_DESCRIPTIONS
    ) {
      return;
    }

    onChange([...descriptions, ""]);
  }

  function handleUpdateDescription(
    index: number,
    value: string
  ) {
    if (disabled) return;

    onChange(
      descriptions.map((description, currentIndex) =>
        currentIndex === index ? value : description
      )
    );
  }

  function handleRemoveDescription(index: number) {
    if (disabled) return;

    onChange(
      descriptions.filter(
        (_, currentIndex) => currentIndex !== index
      )
    );
  }

  return (
    <fieldset disabled={disabled} className="space-y-3">
      <legend className="w-full">
        <span className="flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700">
            Task Descriptions
          </span>

          <span className="text-xs text-slate-500">
            {descriptions.length} / {MAX_TASK_DESCRIPTIONS}
          </span>
        </span>
      </legend>

      <p className="text-xs text-slate-500">
        Add each activity or accomplishment as a separate
        description.
      </p>

      {descriptions.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
          <p className="text-sm text-slate-500">
            No descriptions added.
          </p>

          <p className="mt-1 text-xs text-slate-400">
            Click Add Description to include an activity.
          </p>
        </div>
      )}

      <div className="max-h-[320px] space-y-3 overflow-y-auto pr-1">
        {descriptions.map((description, index) => {
          const descriptionId = `${fieldId}-${index}`;

          const characterCount =
            Array.from(description).length;

          return (
            <div
              key={index}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3"
            >
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor={descriptionId}
                  className="text-xs font-semibold text-slate-600"
                >
                  Description {index + 1}
                </label>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    handleRemoveDescription(index)
                  }
                  title={`Remove description ${index + 1}`}
                  aria-label={`Remove description ${index + 1}`}
                  className="rounded-md p-1.5 text-slate-400 transition hover:bg-red-100 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <textarea
                id={descriptionId}
                rows={3}
                disabled={disabled}
                value={description}
                onChange={(event) =>
                  handleUpdateDescription(
                    index,
                    event.target.value
                  )
                }
                placeholder={`Enter activity or accomplishment ${index + 1}...`}
                className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
              />

              <div className="mt-1 flex justify-end">
                <span
                  className={`text-xs ${
                    characterCount > MAX_DESCRIPTION_LENGTH
                      ? "text-red-600"
                      : "text-slate-400"
                  }`}
                >
                  {characterCount.toLocaleString()} /{" "}
                  {MAX_DESCRIPTION_LENGTH.toLocaleString()}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={
          disabled ||
          descriptions.length >= MAX_TASK_DESCRIPTIONS
        }
        onClick={handleAddDescription}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-blue-300 bg-blue-50 px-4 py-2.5 text-sm font-medium text-blue-700 transition hover:border-blue-400 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus size={17} />
        Add Description
      </button>
    </fieldset>
  );
}