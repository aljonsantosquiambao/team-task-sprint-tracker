
"use client";

import { useState } from "react";
import {
  ShieldCheck,
  Mail,
  MailCheck,
  LockKeyhole,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

import type { User } from "@/types/auth";
import ChangePasswordForm from "@/components/profile/ChangePasswordForm";
import EmailVerificationOtp from "@/components/profile/EmailVerificationOtp";
import EmailOtpSettings from "@/components/profile/EmailOtpSettings";

interface AccountSecurityProps {
  user: User;
  refreshUser: () => Promise<void>;
}

function formatDate(value: string | null) {
  if (!value) {
    return "Not recorded";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not recorded";
  }

  return date.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function AccountSecurity({
  user,
  refreshUser,
}: AccountSecurityProps) {
  const [showChangePassword, setShowChangePassword] =
    useState(false);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  async function handleRefreshStatus() {
    if (isRefreshing) {
      return;
    }

    setError("");
    setSuccess("");
    setIsRefreshing(true);

    try {
      await refreshUser();

      setSuccess("Account information refreshed.");
    } catch {
      setError(
        "Unable to refresh account information. Please try again."
      );
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">

      {/* Section Header */}
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
          <ShieldCheck size={20} />
        </div>

        <div>
          <h2 className="font-semibold text-slate-900">
            Account Security
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Manage your email verification, two-step
            verification, and password.
          </p>
        </div>
      </div>

      {/* Success Message */}
      {success && (
        <div
          role="status"
          className="mt-5 flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
        >
          <CheckCircle2 size={20} className="shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <AlertCircle size={20} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Email Verification */}
      <div className="mt-6 border-b border-slate-200 pb-6">

        <div className="flex flex-wrap items-start gap-3">
          <Mail
            size={20}
            className="mt-1 shrink-0 text-slate-500"
          />

          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-slate-900">
              Email Address
            </h3>

            <p className="mt-1 break-all text-sm text-slate-500">
              {user.email}
            </p>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${user.is_email_verified
                ? "bg-green-50 text-green-700"
                : "bg-amber-50 text-amber-700"
              }`}
          >
            {user.is_email_verified
              ? "Verified"
              : "Unverified"}
          </span>
        </div>

        {user.is_email_verified ? (
          <div className="mt-4 flex items-start gap-3 rounded-lg border border-green-100 bg-green-50 p-4">
            <MailCheck
              size={20}
              className="shrink-0 text-green-600"
            />

            <div>
              <p className="text-sm font-medium text-green-800">
                Your email address is verified.
              </p>

              <p className="mt-1 text-xs text-green-700">
                Verified on:{" "}
                {formatDate(user.email_verified_at)}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">

            <p className="text-sm font-semibold text-amber-900">
              Email Verification Required
            </p>

            <p className="mt-2 text-sm leading-6 text-amber-800">
              Verify your email address to enable password
              recovery and optional email OTP authentication.
            </p>

            <p className="mt-2 text-xs text-amber-700">
              Request a six-digit verification code using
              your current password. Check your inbox or
              spam folder after requesting the code.
            </p>

            {/* Email OTP Verification Component */}
            <EmailVerificationOtp key={user.id} />

          </div>
        )}

        {/* Refresh Account Status */}
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={handleRefreshStatus}
            disabled={isRefreshing}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              size={17}
              className={
                isRefreshing ? "animate-spin" : ""
              }
            />

            {isRefreshing
              ? "Refreshing..."
              : "Refresh Status"}
          </button>
        </div>
      </div>

      {/* Two-Step Email Verification Settings */}
      <EmailOtpSettings
        key={`${user.id}:${user.is_email_verified}:${user.is_email_otp_enabled}`}
        user={user}
      />

      {/* Password Information */}
      <div className="mt-6 flex flex-wrap items-start gap-3">
        <LockKeyhole
          size={20}
          className="mt-1 shrink-0 text-slate-500"
        />

        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900">
            Password
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            Last changed:{" "}
            {formatDate(user.password_changed_at)}
          </p>

          <p className="mt-2 text-xs text-slate-500">
            Use a strong, unique password to protect
            your account.
          </p>
        </div>

        {!showChangePassword && (
          <button
            type="button"
            onClick={() => setShowChangePassword(true)}
            className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-blue-600 transition hover:border-blue-300 hover:bg-blue-50"
          >
            <LockKeyhole size={16} />
            Change Password
          </button>
        )}
      </div>

      {showChangePassword && (
        <ChangePasswordForm
          onCancel={() => setShowChangePassword(false)}
        />
      )}

    </section>
  );
}