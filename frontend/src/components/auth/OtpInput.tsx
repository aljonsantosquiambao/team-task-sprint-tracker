
"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  error?: boolean;
}

export default function OtpInput({
  value,
  onChange,
  length = 6,
  disabled = false,
  autoFocus = true,
  error = false,
}: OtpInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  const [isFocused, setIsFocused] = useState(false);
  const [cursorPosition, setCursorPosition] = useState(0);

  const digits = Array.from(
    { length },
    (_, index) => value[index] ?? ""
  );

  const activeIndex = Math.min(
    cursorPosition,
    length - 1
  );

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRef.current?.focus();
    }
  }, [autoFocus, disabled]);

  function updateCursorPosition() {
    const input = inputRef.current;

    if (input) {
      setCursorPosition(
        input.selectionStart ?? value.length
      );
    }
  }

  function handleChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    if (disabled) {
      return;
    }

    const rawValue = event.target.value;

    const numericValue = rawValue
      .replace(/[^0-9]/g, "")
      .slice(0, length);

    const position =
      event.target.selectionStart ?? rawValue.length;

    const nextPosition = Math.min(
      rawValue
        .slice(0, position)
        .replace(/[^0-9]/g, "").length,
      numericValue.length
    );

    onChange(numericValue);
    setCursorPosition(nextPosition);

    requestAnimationFrame(() => {
      inputRef.current?.setSelectionRange(
        nextPosition,
        nextPosition
      );
    });
  }

  function focusDigit(index: number) {
    const input = inputRef.current;

    if (!input || disabled) {
      return;
    }

    const position = Math.min(index, value.length);

    input.focus();

    input.setSelectionRange(
      position,
      Math.min(position + 1, value.length)
    );

    setCursorPosition(position);
  }

  return (
    <div
      className="relative w-full"
      role="group"
      aria-label="Verification code"
    >
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern={`[0-9]{${length}}`}
        maxLength={length}
        value={value}
        disabled={disabled}
        aria-label={`${length}-digit verification code`}
        aria-invalid={error}
        onChange={handleChange}
        onSelect={updateCursorPosition}
        onFocus={() => {
          setIsFocused(true);
          updateCursorPosition();
        }}
        onBlur={() => setIsFocused(false)}
        className="absolute inset-0 h-full w-full opacity-0"
      />

      <div
        aria-hidden="true"
        className="relative flex w-full items-center justify-center gap-2 sm:gap-3"
      >
        {digits.map((digit, index) => {
          const isActive =
            isFocused &&
            !disabled &&
            index === activeIndex;

          return (
            <div
              key={index}
              onClick={() => focusDigit(index)}
              className={`
                flex h-12 w-full min-w-0 max-w-14
                items-center justify-center
                rounded-xl border
                text-xl font-semibold
                text-slate-900 transition-all
                sm:h-14 sm:text-2xl
                ${
                  disabled
                    ? "cursor-not-allowed bg-slate-100 opacity-60"
                    : "cursor-text bg-white"
                }
                ${
                  error
                    ? "border-red-500"
                    : isActive
                      ? "border-blue-600"
                      : "border-slate-300"
                }
                ${
                  isActive
                    ? error
                      ? "ring-2 ring-red-100"
                      : "ring-2 ring-blue-100"
                    : ""
                }
              `}
            >
              {digit}
            </div>
          );
        })}
      </div>
    </div>
  );
}
