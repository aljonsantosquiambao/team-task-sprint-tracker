
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  ListTodo,
  Loader2,
  Mail,
  ShieldCheck,
  Clock,
} from "lucide-react";

import { authService } from "@/services/authService";
import { useOtpCountdown } from "@/hooks/useOtpCountdown";

type RecoveryMethod = "otp" | "link";

const RECOVERY_STORAGE_KEY =
  "taskflow_password_recovery";

export default function ForgotPasswordPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [recoveryMethod, setRecoveryMethod] =
    useState<RecoveryMethod>("otp");

  const [challengeId, setChallengeId] =
    useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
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


  async function requestRecovery() {
    if (isLoading || !email.trim()) {
      return;
    }

    setError("");
    setIsLoading(true);

    try {
      if (recoveryMethod === "otp") {
        const response =
          await authService.requestPasswordOtp({
            email: email.trim(),
          });

        // Replace recovery storage only after
        // receiving a successful API response.
        sessionStorage.setItem(
          RECOVERY_STORAGE_KEY,
          JSON.stringify({
            email: email.trim(),
            challengeId: response.challenge_id,
            expiresAt: response.expires_at,
            resendAvailableAt:
              Date.now() +
              response.resend_after_seconds * 1000,
          })
        );

        setChallengeId(response.challenge_id);

        startCountdown(
          response.expires_at,
          response.resend_after_seconds
        );
      } else {
        await authService.forgotPassword({
          email: email.trim(),
        });

        // Clear OTP recovery information after
        // successfully requesting a reset link.
        sessionStorage.removeItem(
          RECOVERY_STORAGE_KEY
        );

        setChallengeId(null);
        resetCountdown();
      }

      setIsSubmitted(true);
    } catch {
      // The server may have replaced the previous
      // challenge even if the response was lost.
      // Reset local recovery state safely.
      try {
        sessionStorage.removeItem(
          RECOVERY_STORAGE_KEY
        );
      } catch {
        // Browser storage may be unavailable.
      }

      setChallengeId(null);
      resetCountdown();
      setIsSubmitted(false);

      setError(
        "Unable to complete your recovery request. " +
        "Please wait at least 60 seconds and try again."
      );
    } finally {
      setIsLoading(false);
    }
  }


  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    await requestRecovery();
  }

  async function handleResend() {
    if (
      isLoading ||
      recoveryMethod !== "otp" ||
      !canResend
    ) {
      return;
    }

    await requestRecovery();
  }

  function handleContinue() {
    if (
      isLoading ||
      !challengeId ||
      !isActive ||
      isExpired
    ) {
      return;
    }

    router.push("/reset-password?method=otp");
  }

  function handleTryAgain() {
    sessionStorage.removeItem(RECOVERY_STORAGE_KEY);

    setChallengeId(null);
    setIsSubmitted(false);
    setError("");

    resetCountdown();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">

        {/* Application Branding */}
        <div className="mb-8 flex items-center justify-center gap-3">
          <div className="rounded-xl bg-blue-600 p-3 text-white">
            <ListTodo className="h-7 w-7" />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              TaskFlow
            </h1>

            <p className="text-sm text-slate-500">
              Team Task & Sprint Tracker
            </p>
          </div>
        </div>

        {/* Main Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">

          {isSubmitted ? (
            <div className="text-center">

              <CheckCircle2 className="mx-auto mb-5 h-16 w-16 text-green-600" />

              <h2 className="text-2xl font-bold text-slate-900">
                Check Your Email
              </h2>

              <p
                role="status"
                className="mt-3 text-sm leading-6 text-slate-500"
              >
                {recoveryMethod === "otp"
                  ? "If an active account with a verified email address exists, you may receive a six-digit password recovery code shortly."
                  : "If an active account with a verified email address exists, you may receive a password reset link shortly."}
              </p>

              <div className="mt-4 break-all rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm font-medium text-slate-700">
                {email.trim()}
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-left text-sm text-red-700"
                >
                  <AlertCircle className="h-5 w-5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* OTP Recovery Controls */}
              {recoveryMethod === "otp" && (
                <div className="mt-6 space-y-4">

                  <div className="flex items-center justify-center gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-700">
                    <Clock size={17} />

                    {!isActive || isExpired
                      ? "Verification request expired."
                      : `Code expires in ${expirationLabel}`}
                  </div>

                  <button
                    type="button"
                    onClick={handleContinue}
                    disabled={
                      isLoading ||
                      !challengeId ||
                      !isActive ||
                      isExpired
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Enter Verification Code
                    <ArrowRight size={18} />
                  </button>

                  {!isExpired && isActive && (
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={isLoading || !canResend}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-blue-600 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" />
                          Processing Request...
                        </>
                      ) : canResend ? (
                        "Resend Verification Code"
                      ) : (
                        `Resend available in ${resendLabel}`
                      )}
                    </button>
                  )}

                </div>
              )}

              {/* Recovery Instructions */}
              <div className="mt-6 rounded-lg bg-slate-50 p-4 text-left text-sm leading-6 text-slate-600">

                <p className="font-semibold text-slate-800">
                  Did not receive an email?
                </p>

                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>Check your spam or junk folder.</li>
                  <li>Confirm your email address is correct.</li>
                  <li>Make sure your email is verified.</li>
                  <li>Wait at least 60 seconds before retrying.</li>
                </ul>

              </div>

              <button
                type="button"
                onClick={handleTryAgain}
                disabled={isLoading}
                className="mt-6 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                {recoveryMethod === "otp" && isExpired
                  ? "Request a New Code"
                  : "Change Email or Recovery Method"}
              </button>

            </div>
          ) : (
            <>
              {/* Page Heading */}
              <div className="text-center">

                <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-blue-50">
                  <KeyRound className="h-8 w-8 text-blue-600" />
                </div>

                <h2 className="text-2xl font-bold text-slate-900">
                  Forgot Password?
                </h2>

                <p className="mt-3 text-sm leading-6 text-slate-500">
                  Enter your registered email address
                  and choose your preferred password
                  recovery method.
                </p>

              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form
                onSubmit={handleSubmit}
                className="mt-8 space-y-5"
              >

                {/* Email Address */}
                <div>
                  <label
                    htmlFor="email"
                    className="mb-2 block text-sm font-medium text-slate-700"
                  >
                    Email Address
                  </label>

                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />

                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="Enter your email address"
                      value={email}
                      onChange={(event) =>
                        setEmail(event.target.value)
                      }
                      required
                      maxLength={255}
                      disabled={isLoading}
                      className="w-full rounded-lg border border-slate-300 py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
                    />
                  </div>
                </div>

                {/* Recovery Method Selector */}
                <fieldset
                  disabled={isLoading}
                  className="space-y-3"
                >
                  <legend className="mb-2 text-sm font-medium text-slate-700">
                    Password Recovery Method
                  </legend>

                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border p-4 transition ${recoveryMethod === "otp"
                        ? "border-blue-500 bg-blue-50"
                        : "border-slate-200 hover:bg-slate-50"
                      }`}
                  >
                    <ShieldCheck
                      size={23}
                      className="shrink-0 text-blue-600"
                    />

                    <div className="flex-1">
                      <p className="text-sm font-semibold text-slate-900">
                        Email Verification Code
                      </p>

                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Receive a six-digit verification code.
                      </p>
                    </div>

                    <input
                      type="radio"
                      name="recoveryMethod"
                      value="otp"
                      checked={recoveryMethod === "otp"}
                      onChange={() =>
                        setRecoveryMethod("otp")
                      }
                      className="h-4 w-4 accent-blue-600"
                    />
                  </label>

                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border p-4 transition ${recoveryMethod === "link"
                        ? "border-blue-500 bg-blue-50"
                        : "border-slate-200 hover:bg-slate-50"
                      }`}
                  >
                    <Mail
                      size={23}
                      className="shrink-0 text-blue-600"
                    />

                    <div className="flex-1">
                      <p className="text-sm font-semibold text-slate-900">
                        Password Reset Link
                      </p>

                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Receive a secure password reset link.
                      </p>
                    </div>

                    <input
                      type="radio"
                      name="recoveryMethod"
                      value="link"
                      checked={recoveryMethod === "link"}
                      onChange={() =>
                        setRecoveryMethod("link")
                      }
                      className="h-4 w-4 accent-blue-600"
                    />
                  </label>
                </fieldset>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isLoading || !email.trim()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Processing Request...
                    </>
                  ) : recoveryMethod === "otp" ? (
                    "Send Verification Code"
                  ) : (
                    "Send Reset Link"
                  )}
                </button>

              </form>
            </>
          )}

          {/* Back to Login */}
          <Link
            href="/"
            onClick={() => {
              sessionStorage.removeItem(
                RECOVERY_STORAGE_KEY
              );
            }}
            className="mt-6 flex items-center justify-center gap-2 text-sm font-medium text-blue-600 transition hover:text-blue-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Login
          </Link>

        </div>

        {/* Footer */}
        <p className="mt-6 text-center text-xs text-slate-400">
          TaskFlow | Team Task & Sprint Tracker
        </p>

      </div>
    </main>
  );
}