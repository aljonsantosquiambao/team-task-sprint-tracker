"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  AlertCircle,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { authService } from "@/services/authService";

interface ChangePasswordFormProps {
  onCancel: () => void;
}

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  disabled: boolean;
  minLength: number;
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  disabled,
  minLength,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-medium text-slate-700"
      >
        {label}
      </label>

      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          maxLength={128}
          disabled={disabled}
          className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 pr-12 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
        />

        <button
          type="button"
          onClick={() => setVisible(!visible)}
          disabled={disabled}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
        >
          {visible ? (
            <EyeOff size={18} />
          ) : (
            <Eye size={18} />
          )}
        </button>
      </div>
    </div>
  );
}

export default function ChangePasswordForm({
  onCancel,
}: ChangePasswordFormProps) {
  const router = useRouter();
  const { logout } = useAuth();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    setError("");

    if (!currentPassword) {
      setError("Please enter your current password.");
      return;
    }

    if (
      newPassword.length < 8 ||
      newPassword.length > 128
    ) {
      setError(
        "New password must contain between 8 and 128 characters."
      );
      return;
    }

    if (currentPassword === newPassword) {
      setError(
        "Your new password must be different from your current password."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    setIsSubmitting(true);

    try {
      await authService.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
    } catch {
      setError(
        "Unable to change your password. Check your current password and try again. If the request timed out, try signing in with your new password."
      );
      setIsSubmitting(false);
      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");

    logout();

    router.replace("/?passwordChanged=true");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-5 space-y-5 rounded-xl border border-slate-200 bg-slate-50 p-5"
    >
      <div>
        <h3 className="font-semibold text-slate-900">
          Change Password
        </h3>

        <p className="mt-1 text-sm text-slate-500">
          Enter your current password and choose a new
          password for your account.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <PasswordField
        id="current-password"
        label="Current Password"
        value={currentPassword}
        onChange={setCurrentPassword}
        autoComplete="current-password"
        disabled={isSubmitting}
        minLength={1}
      />

      <PasswordField
        id="new-password"
        label="New Password"
        value={newPassword}
        onChange={setNewPassword}
        autoComplete="new-password"
        disabled={isSubmitting}
        minLength={8}
      />

      <PasswordField
        id="confirm-new-password"
        label="Confirm New Password"
        value={confirmPassword}
        onChange={setConfirmPassword}
        autoComplete="new-password"
        disabled={isSubmitting}
        minLength={8}
      />

      <div className="rounded-lg border border-blue-100 bg-blue-50 p-4 text-sm text-blue-700">
        <p className="font-semibold">
          Password Requirements
        </p>

        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>At least 8 characters.</li>
          <li>Maximum of 128 characters.</li>
          <li>Different from your current password.</li>
          <li>New password and confirmation must match.</li>
        </ul>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Changing your password will invalidate your
        previous login sessions. You will need to sign
        in again using your new password.
      </div>

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <Loader2 size={17} className="animate-spin" />
          ) : (
            <LockKeyhole size={17} />
          )}

          {isSubmitting
            ? "Changing Password..."
            : "Update Password"}
        </button>
      </div>
    </form>
  );
}