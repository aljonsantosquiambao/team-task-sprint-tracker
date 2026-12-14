
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Mail,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Clock,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { authService } from "@/services/authService";
import OtpInput from "@/components/auth/OtpInput";
import { useOtpCountdown } from "@/hooks/useOtpCountdown";

export default function EmailVerificationOtp() {
  const router = useRouter();
  const { logout } = useAuth();

  const [currentPassword, setCurrentPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otp, setOtp] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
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

  async function handleRequestOtp(
     event: React.SyntheticEvent
  ) {
    event.preventDefault();

    if (isSubmitting || !currentPassword) {
      return;
    }

    if (challengeId && !canResend && !isExpired) {
      return;
    }

    setError("");
    setSuccess("");
    setIsSubmitting(true);

    try {
      const response = await authService.requestEmailOtp({
        current_password: currentPassword,
      });

      setChallengeId(response.challenge_id);
      setOtp("");

      startCountdown(
        response.expires_at,
        response.resend_after_seconds
      );

      setSuccess(
        "Verification code sent. Please check your inbox or spam folder."
      );
    } catch {
      setError(
        "Unable to request a verification code. Check your password or try again later."
      );
    } finally {
      setCurrentPassword("");
      setShowPassword(false);
      setIsSubmitting(false);
    }
  }

  async function handleVerifyOtp(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      isSubmitting ||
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
      await authService.verifyEmailOtp({
        challenge_id: challengeId,
        otp,
        current_password: currentPassword,
      });

      setChallengeId(null);
      setOtp("");
      setCurrentPassword("");
      resetCountdown();

      logout();

      router.replace("/?emailVerified=true");
    } catch {
      setError(
        "Unable to verify your email. Check your verification code and password, then try again."
      );

      setOtp("");
    } finally {
      setCurrentPassword("");
      setShowPassword(false);
      setIsSubmitting(false);
    }
  }

  function handleCancel() {
    if (isSubmitting) {
      return;
    }

    setChallengeId(null);
    setCurrentPassword("");
    setShowPassword(false);
    setOtp("");
    setError("");
    setSuccess("");

    resetCountdown();
  }

  const passwordField = (
    <div>
      <label
        htmlFor="email-verification-password"
        className="mb-2 block text-sm font-medium text-slate-700"
      >
        Current password
      </label>

      <div className="relative">
        <input
          id="email-verification-password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          required
          maxLength={128}
          disabled={isSubmitting}
          value={currentPassword}
          onChange={(event) =>
            setCurrentPassword(event.target.value)
          }
          placeholder="Enter your current password"
          className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 pr-12 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() =>
            setShowPassword((previous) => !previous)
          }
          aria-label={
            showPassword ? "Hide password" : "Show password"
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
    <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
          <ShieldCheck size={20} />
        </div>

        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Verify Email Address
          </h4>

          <p className="mt-1 text-xs leading-5 text-slate-500">
            Confirm ownership of your email address using a
            secure six-digit verification code.
          </p>
        </div>
      </div>

      {success && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
        >
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!challengeId ? (
        <form
          onSubmit={handleRequestOtp}
          className="space-y-4"
        >
          <p className="text-sm text-slate-600">
            Enter your current password to request a
            verification code.
          </p>

          {passwordField}

          <button
            type="submit"
            disabled={isSubmitting || !currentPassword}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Mail size={18} />
            )}

            {isSubmitting
              ? "Sending code..."
              : "Send Verification Code"}
          </button>
        </form>
      ) : (
        <>
          <form
            onSubmit={handleVerifyOtp}
            className="space-y-4"
          >
            <p className="text-sm font-medium text-slate-700">
              Enter your verification code
            </p>

            <OtpInput
              value={otp}
              onChange={setOtp}
              length={6}
              disabled={
                isSubmitting || isExpired || !isActive
              }
              error={!!error}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={`flex items-center gap-1 ${
                  isExpired
                    ? "text-red-600"
                    : "text-slate-500"
                }`}
              >
                <Clock size={14} />

                {isExpired
                  ? "Verification code expired"
                  : `Expires in ${expirationLabel}`}
              </span>

              {!canResend && !isExpired && (
                <span className="text-slate-500">
                  Resend in {resendLabel}
                </span>
              )}
            </div>

            {passwordField}

            <button
              type="submit"
              disabled={
                isSubmitting ||
                isExpired ||
                !isActive ||
                !currentPassword ||
                otp.length !== 6
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <ShieldCheck size={18} />
              )}

              {isSubmitting
                ? "Processing..."
                : "Verify Email Address"}
            </button>

            {(canResend || isExpired) && (
              <button
                type="button"
                disabled={isSubmitting || !currentPassword}
                onClick={(event) => {
                    void handleRequestOtp(event);
                }}
                className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-blue-600 transition hover:bg-blue-50 disabled:opacity-60"
              >
                {isExpired
                  ? "Request New Verification Code"
                  : "Resend Verification Code"}
              </button>
            )}
          </form>

          <button
            type="button"
            onClick={handleCancel}
            disabled={isSubmitting}
            className="w-full text-sm font-medium text-slate-500 hover:text-slate-700 disabled:opacity-60"
          >
            Cancel verification
          </button>
        </>
      )}

      <p className="text-xs leading-5 text-slate-500">
        For your security, you will be required to sign in
        again after successfully verifying your email address.
      </p>
    </div>
  );
}
