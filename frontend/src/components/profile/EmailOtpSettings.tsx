
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  ShieldAlert,
  LockKeyhole,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Mail,
} from "lucide-react";

import type { User } from "@/types/auth";
import { useAuth } from "@/context/AuthContext";
import { authService } from "@/services/authService";
import OtpInput from "@/components/auth/OtpInput";
import { useOtpCountdown } from "@/hooks/useOtpCountdown";

interface EmailOtpSettingsProps {
  user: User;
}

export default function EmailOtpSettings({
  user,
}: EmailOtpSettingsProps) {
  const router = useRouter();
  const { logout } = useAuth();

  const [targetEnabled, setTargetEnabled] =
    useState<boolean | null>(null);

  const [currentPassword, setCurrentPassword] =
    useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [challengeId, setChallengeId] =
    useState<string | null>(null);

  const [otp, setOtp] = useState("");

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const {
    isActive,
    isExpired,
    canResend,
    expirationLabel,
    resendLabel,
    startCountdown,
    resetCountdown,
  } = useOtpCountdown();

  const isEnabled = user.is_email_otp_enabled;
  const isVerified = user.is_email_verified;

  function clearSensitiveFields() {
    setCurrentPassword("");
    setShowPassword(false);
    setOtp("");
  }

  function handleStart() {
    if (!isVerified || isSubmitting) {
      return;
    }

    clearSensitiveFields();
    resetCountdown();

    setChallengeId(null);
    setSuccess("");
    setError("");

    setTargetEnabled(!isEnabled);
  }

  function handleCancel() {
    if (isSubmitting) {
      return;
    }

    clearSensitiveFields();
    resetCountdown();

    setChallengeId(null);
    setTargetEnabled(null);
    setSuccess("");
    setError("");
  }

  async function handleRequestOtp(
    event: React.SyntheticEvent
  ) {
    event.preventDefault();

    if (
      isSubmitting ||
      !isVerified ||
      targetEnabled === null ||
      targetEnabled === isEnabled ||
      !currentPassword
    ) {
      return;
    }

    if (
      challengeId &&
      isActive &&
      !isExpired &&
      !canResend
    ) {
      return;
    }

    setError("");
    setSuccess("");
    setIsSubmitting(true);

    try {
      const response =
        await authService.requestOtpSettingsChange({
          enabled: targetEnabled,
          current_password: currentPassword,
        });

      setChallengeId(response.challenge_id);
      setOtp("");

      startCountdown(
        response.expires_at,
        response.resend_after_seconds
      );

      setSuccess(
        "A verification code has been requested. " +
          "Please check your email inbox or spam folder."
      );
    } catch {
      setError(
        "Unable to request a verification code. " +
          "Check your current password or try again later."
      );
    } finally {
      setCurrentPassword("");
      setShowPassword(false);
      setIsSubmitting(false);
    }
  }

  async function handleConfirm(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      isSubmitting ||
      !isVerified ||
      targetEnabled === null ||
      targetEnabled === isEnabled ||
      !challengeId ||
      !isActive ||
      isExpired ||
      !currentPassword ||
      !/^[0-9]{6}$/.test(otp)
    ) {
      return;
    }

    setError("");
    setSuccess("");
    setIsSubmitting(true);

    try {
      await authService.confirmOtpSettingsChange({
        challenge_id: challengeId,
        enabled: targetEnabled,
        otp,
        current_password: currentPassword,
      });

      clearSensitiveFields();
      resetCountdown();

      setChallengeId(null);
      setTargetEnabled(null);

      // Backend invalidates existing authentication
      // sessions after a successful settings change.
      logout();

      router.replace("/?otpSettingsChanged=true");
    } catch {
      setOtp("");

      setError(
        "Unable to update your security settings. " +
          "Check your password and verification code, " +
          "or request a new code."
      );
    } finally {
      setCurrentPassword("");
      setShowPassword(false);
      setIsSubmitting(false);
    }
  }

  const passwordField = (
    <div>
      <label
        htmlFor="otp-settings-password"
        className="mb-2 block text-sm font-medium text-slate-700"
      >
        Current Password
      </label>

      <div className="relative">
        <LockKeyhole
          size={18}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />

        <input
          id="otp-settings-password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          placeholder="Enter your current password"
          value={currentPassword}
          onChange={(event) =>
            setCurrentPassword(event.target.value)
          }
          required
          maxLength={128}
          disabled={isSubmitting}
          className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-10 pr-12 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
        />

        <button
          type="button"
          onClick={() =>
            setShowPassword(!showPassword)
          }
          disabled={isSubmitting}
          aria-label={
            showPassword
              ? "Hide password"
              : "Show password"
          }
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
        >
          {showPassword ? (
            <EyeOff size={18} />
          ) : (
            <Eye size={18} />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="mt-6 border-b border-slate-200 pb-6">

      {/* Two-Step Verification Information */}
      <div className="flex flex-wrap items-start gap-3">

        <ShieldCheck
          size={20}
          className="mt-1 shrink-0 text-blue-600"
        />

        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900">
            Two-Step Verification
          </h3>

          <p className="mt-1 text-sm leading-6 text-slate-500">
            Require an email verification code in
            addition to your password when signing in.
          </p>

          <div className="mt-2 flex items-center gap-2">
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                isEnabled
                  ? "bg-green-50 text-green-700"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {isEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>
        </div>

        {/* Security Settings Switch */}
        <button
          type="button"
          role="switch"
          aria-label="Two-step email verification"
          aria-checked={isEnabled}
          disabled={
            !isVerified ||
            isSubmitting ||
            targetEnabled !== null
          }
          onClick={handleStart}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus:outline-none focus:ring-4 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-50 ${
            isEnabled
              ? "bg-blue-600"
              : "bg-slate-300"
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
              isEnabled
                ? "translate-x-5"
                : "translate-x-0.5"
            }`}
          />
        </button>

      </div>

      {/* Unverified Email Notice */}
      {!isVerified && (
        <div className="mt-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">

          <ShieldAlert
            size={20}
            className="shrink-0 text-amber-600"
          />

          <div>
            <p className="text-sm font-semibold text-amber-900">
              Email Verification Required
            </p>

            <p className="mt-1 text-sm leading-6 text-amber-800">
              Verify your email address before
              managing two-step verification.
            </p>
          </div>

        </div>
      )}

      {/* Current Security Status */}
      {isVerified && targetEnabled === null && (
        <div
          className={`mt-4 flex items-start gap-3 rounded-lg border p-4 ${
            isEnabled
              ? "border-green-100 bg-green-50"
              : "border-slate-200 bg-slate-50"
          }`}
        >
          {isEnabled ? (
            <ShieldCheck
              size={20}
              className="shrink-0 text-green-600"
            />
          ) : (
            <ShieldAlert
              size={20}
              className="shrink-0 text-slate-500"
            />
          )}

          <div>
            <p
              className={`text-sm font-medium ${
                isEnabled
                  ? "text-green-800"
                  : "text-slate-700"
              }`}
            >
              {isEnabled
                ? "Two-step verification is active."
                : "Two-step verification is currently disabled."}
            </p>

            <p className="mt-1 text-xs leading-5 text-slate-600">
              {isEnabled
                ? "You will receive a verification code when signing in."
                : "Enable this feature to add another layer of account protection."}
            </p>
          </div>

        </div>
      )}

      {/* Settings Change Form */}
      {isVerified && targetEnabled !== null && (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-5">

          <div className="flex items-start gap-3">
            <ShieldCheck
              size={22}
              className="shrink-0 text-blue-600"
            />

            <div>
              <h4 className="font-semibold text-slate-900">
                {targetEnabled
                  ? "Enable Two-Step Verification"
                  : "Disable Two-Step Verification"}
              </h4>

              <p className="mt-1 text-sm leading-6 text-slate-500">
                Confirm your identity using your current
                password and an email verification code.
              </p>
            </div>
          </div>

          {!targetEnabled && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-800">
              Disabling two-step verification removes
              the additional email code requirement
              when signing in.
            </div>
          )}

          {/* Success Message */}
          {success && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
            >
              <CheckCircle2
                size={18}
                className="shrink-0"
              />
              <span>{success}</span>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle
                size={18}
                className="shrink-0"
              />
              <span>{error}</span>
            </div>
          )}

          {/* Request Verification Code */}
          {!challengeId ? (
            <form
              onSubmit={handleRequestOtp}
              className="mt-5 space-y-4"
            >
              {passwordField}

              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  !currentPassword ||
                  targetEnabled === isEnabled
                }
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2
                      size={18}
                      className="animate-spin"
                    />
                    Requesting Code...
                  </>
                ) : (
                  <>
                    <Mail size={18} />
                    Send Verification Code
                  </>
                )}
              </button>

            </form>
          ) : (
            <form
              onSubmit={handleConfirm}
              className="mt-5 space-y-4"
            >

              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">
                  Verification Code
                </p>

                <p className="mb-3 break-all text-xs text-slate-500">
                  Check your email: {user.email}
                </p>

                <OtpInput
                  value={otp}
                  onChange={setOtp}
                  length={6}
                  disabled={
                    isSubmitting ||
                    !isActive ||
                    isExpired
                  }
                  error={!!error}
                />
              </div>

              {/* Expiration Countdown */}
              <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
                <Clock size={16} />

                {!isActive || isExpired
                  ? "Verification code expired."
                  : `Code expires in ${expirationLabel}`}
              </div>

              {passwordField}

              {/* Confirm Settings Change */}
              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  !currentPassword ||
                  otp.length !== 6 ||
                  !isActive ||
                  isExpired ||
                  targetEnabled === isEnabled
                }
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2
                      size={18}
                      className="animate-spin"
                    />
                    Processing...
                  </>
                ) : targetEnabled ? (
                  "Confirm and Enable"
                ) : (
                  "Confirm and Disable"
                )}
              </button>

              {/* Resend Verification Code */}
              <button
                type="button"
                onClick={(event) => {
                  void handleRequestOtp(event);
                }}
                disabled={
                  isSubmitting ||
                  !currentPassword ||
                  targetEnabled === isEnabled ||
                  (isActive && !isExpired && !canResend)
                }
                className="w-full rounded-lg border border-blue-300 bg-white px-4 py-3 text-sm font-semibold text-blue-600 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting
                  ? "Please wait..."
                  : !isActive || isExpired
                    ? "Request a New Code"
                    : canResend
                      ? "Resend Verification Code"
                      : `Resend available in ${resendLabel}`}
              </button>

              <p className="text-center text-xs text-slate-500">
                Enter your current password before
                requesting another verification code.
              </p>

            </form>
          )}

          {/* Session Invalidation Notice */}
          <div className="mt-5 flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-800">
            <ShieldCheck
              size={17}
              className="shrink-0"
            />

            <span>
              After updating this setting, your existing
              login sessions will be invalidated and
              you will need to sign in again.
            </span>
          </div>

          {/* Cancel Settings Change */}
          <button
            type="button"
            onClick={handleCancel}
            disabled={isSubmitting}
            className="mt-4 w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
          >
            Cancel
          </button>

        </div>
      )}

    </div>
  );
}
