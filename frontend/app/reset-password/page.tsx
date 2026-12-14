"use client";

import {
  Suspense,
  useState,
  useEffect,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  ListTodo,
  Loader2,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";
import { authService } from "@/services/authService";

import OtpInput from "@/components/auth/OtpInput";
import { useOtpCountdown } from "@/hooks/useOtpCountdown";

const RECOVERY_STORAGE_KEY = "taskflow_password_recovery";
type Recovery = { email: string; challengeId: string; expiresAt: string; resendAvailableAt: number };
const subscribe = () => () => { };
const clientReady = () => true;
const serverReady = () => false;
function readStorage() {
  try { return sessionStorage.getItem(RECOVERY_STORAGE_KEY) ?? ""; }
  catch { return ""; }
}
function parseRecovery(raw: string): Recovery | null {
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data.email !== "string" || !data.email.trim() || data.email.length > 255 ||
      typeof data.challengeId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.challengeId) ||
      typeof data.expiresAt !== "string" || !Number.isFinite(Date.parse(data.expiresAt)) ||
      typeof data.resendAvailableAt !== "number" || !Number.isFinite(data.resendAvailableAt)) return null;
    return data;
  } catch { return null; }
}
function clearRecovery() {
  try { sessionStorage.removeItem(RECOVERY_STORAGE_KEY); } catch { /* Storage unavailable. */ }
}
function ResetPasswordContent() {
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const searchParams = useSearchParams();
  const otpMode = searchParams.get("method") === "otp" && !searchParams.has("token");
  if (!ready) return <div role="status" className="p-8 text-center">Loading recovery request...</div>;
  return <ResetPasswordForm otpMode={otpMode} />;
}
function ResetPasswordForm({ otpMode }: { otpMode: boolean }) {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const { logout } = useAuth();
  const [recovery, setRecovery] = useState<Recovery | null>(() => otpMode ? parseRecovery(readStorage()) : null);
  const [otp, setOtp] = useState("");
  const [isResending, setIsResending] = useState(false);
  const [notice, setNotice] = useState("");
  const { isActive, isExpired, canResend, expirationLabel, resendLabel, startCountdown, resetCountdown } = useOtpCountdown();
  // Initialize the countdown once on mount using the original absolute deadline.
  const [initialTimer] = useState(() => recovery);
  useEffect(() => {
    if (initialTimer) startCountdown(initialTimer.expiresAt, Math.max(0, Math.ceil((initialTimer.resendAvailableAt - Date.now()) / 1000)));
    // The initial timer is deliberately not restarted on subsequent renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTimer]);
  const validRecovery = !!recovery;
  const otpReady = validRecovery && isActive && !isExpired && /^[0-9]{6}$/.test(otp);


  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState("");

  const validToken =
    !!token &&
    token.length >= 32 &&
    token.length <= 256;

  const passwordsMatch =
    password.length > 0 &&
    password === confirmPassword;

  const validPassword =
    password.length >= 8 &&
    password.length <= 128;


  async function handleResend() {
    if (
      !recovery ||
      isLoading ||
      isResending ||
      !canResend
    ) {
      return;
    }

    setIsResending(true);
    setError("");
    setNotice("");
    setOtp("");

    try {
      const response =
        await authService.requestPasswordOtp({
          email: recovery.email,
        });

      const next = {
        email: recovery.email,
        challengeId: response.challenge_id,
        expiresAt: response.expires_at,
        resendAvailableAt:
          Date.now() +
          response.resend_after_seconds * 1000,
      };

      // Persist the replacement challenge before
      // updating the interface.
      sessionStorage.setItem(
        RECOVERY_STORAGE_KEY,
        JSON.stringify(next)
      );

      setRecovery(next);

      startCountdown(
        next.expiresAt,
        response.resend_after_seconds
      );

      setNotice(
        "If an eligible account exists, " +
        "a new code may be sent shortly."
      );
    } catch {
      // The previous challenge may already have
      // been invalidated by the backend.
      try {
        clearRecovery();
      } catch {
        // Browser storage may be unavailable.
      }

      setRecovery(null);
      setOtp("");
      resetCountdown();

      // Clear sensitive password information.
      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setShowConfirmPassword(false);

      setNotice("");

      setError(
        "Unable to request another code. " +
        "Please wait at least 60 seconds " +
        "and start a new recovery request."
      );
    } finally {
      setIsResending(false);
    }
  }


  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (isLoading || isResending) {
      return;
    }

    setError("");

    if (otpMode ? !otpReady || !recovery || Date.now() >= Date.parse(recovery.expiresAt) : !token || !validToken) {
      setError(otpMode ? "Enter a valid, unexpired verification code." : "Invalid password reset link.");
      return;
    }

    if (!validPassword) {
      setError(
        "Password must contain between 8 and 128 characters."
      );
      return;
    }

    if (!passwordsMatch) {
      setError("Passwords do not match.");
      return;
    }

    setIsLoading(true);

    try {
      if (otpMode && recovery) {
        await authService.resetPasswordWithOtp({ challenge_id: recovery.challengeId, email: recovery.email, otp, new_password: password });
      } else if (token) {
        await authService.resetPassword({ token, new_password: password });
      } else { return; }
      clearRecovery();
      setOtp("");
      setRecovery(null);
      resetCountdown();
      setShowPassword(false);
      setShowConfirmPassword(false);

      setPassword("");
      setConfirmPassword("");
      setIsSuccess(true);

      // Remove the consumed token from the URL.
      window.history.replaceState(
        window.history.state,
        "",
        "/reset-password"
      );

      // Existing sessions are invalidated by the backend.
      logout();

    } catch {
      setOtp("");
      setError(
        otpMode ? "Unable to reset your password. Check your code or request a new recovery code." :
          "Unable to reset your password. The link may be invalid or expired. Please request a new reset link."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">

        {/* Application branding */}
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

        {/* Main card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">

          {isSuccess ? (
            <div className="text-center">

              <CheckCircle2 className="mx-auto mb-5 h-16 w-16 text-green-600" />

              <h2 className="text-2xl font-bold text-slate-900">
                Password Reset Successfully!
              </h2>

              <p
                role="status"
                className="mt-3 text-sm leading-6 text-slate-500"
              >
                Your password has been updated.
                Please log in using your new password.
              </p>

              <div className="mt-6 flex items-start gap-3 rounded-lg bg-green-50 p-4 text-left text-sm text-green-800">
                <ShieldCheck className="h-5 w-5 shrink-0" />

                <p>
                  For your security, previous login
                  sessions have been invalidated.
                </p>
              </div>

              <Link
                href="/?passwordReset=true"
                className="mt-8 block w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700"
              >
                Back to Login
              </Link>

            </div>
          ) : (otpMode ? !validRecovery : !validToken) ? (
            <div className="text-center">

              <AlertCircle className="mx-auto mb-5 h-16 w-16 text-red-500" />

              <h2 className="text-2xl font-bold text-slate-900">
                {otpMode ? "Recovery Request Missing" : "Invalid Reset Link"}
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                {otpMode ? "Please start a new password recovery request." : "This password reset link is missing or incorrectly formatted. Please request a new password reset link."}
              </p>

              <Link
                href="/forgot-password"
                onClick={clearRecovery}
                className="mt-8 block w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700"
              >
                Request New Recovery
              </Link>

            </div>
          ) : (
            <>
              <div className="text-center">

                <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-blue-50">
                  <LockKeyhole className="h-8 w-8 text-blue-600" />
                </div>

                <h2 className="text-2xl font-bold text-slate-900">
                  Reset Your Password
                </h2>

                <p className="mt-3 text-sm leading-6 text-slate-500">
                  Create a new password to regain
                  access to your TaskFlow account.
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

                {otpMode && recovery && (
                  <div className="space-y-3">
                    <p className="break-all text-sm text-slate-600">Email: {recovery.email}</p>
                    <p className="text-sm font-medium text-slate-700">Verification Code</p>
                    <OtpInput value={otp} onChange={setOtp} length={6} disabled={isLoading || isResending || !isActive || isExpired} error={!!error} />
                    <p className="text-center text-sm text-slate-500">{!isActive ? "Loading countdown..." : isExpired ? "Code expired. Request a new recovery code." : `Code expires in ${expirationLabel}`}</p>
                    {isActive && !isExpired && <button type="button" onClick={handleResend} disabled={isLoading || isResending || !canResend} className="w-full text-sm font-semibold text-blue-600 disabled:opacity-60">{isResending ? "Requesting..." : canResend ? "Resend Verification Code" : `Resend available in ${resendLabel}`}</button>}
                    {notice && <p role="status" className="text-sm text-slate-600">{notice}</p>}
                    {isExpired && <Link href="/forgot-password" onClick={clearRecovery} className="block text-center text-sm font-semibold text-blue-600">Request a New Code</Link>}
                  </div>
                )}
                {/* New password */}
                <div>
                  <label
                    htmlFor="password"
                    className="mb-2 block text-sm font-medium text-slate-700"
                  >
                    New Password
                  </label>

                  <div className="relative">

                    <LockKeyhole className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />

                    <input
                      id="password"
                      name="password"
                      type={
                        showPassword
                          ? "text"
                          : "password"
                      }
                      autoComplete="new-password"
                      placeholder="Enter new password"
                      value={password}
                      onChange={(event) =>
                        setPassword(event.target.value)
                      }
                      minLength={8}
                      maxLength={128}
                      required
                      disabled={isLoading || isResending}
                      className="w-full rounded-lg border border-slate-300 py-3 pl-11 pr-12 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />

                    <button
                      type="button"
                      aria-label={
                        showPassword
                          ? "Hide password"
                          : "Show password"
                      }
                      onClick={() =>
                        setShowPassword(!showPassword)
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? (
                        <EyeOff className="h-5 w-5" />
                      ) : (
                        <Eye className="h-5 w-5" />
                      )}
                    </button>

                  </div>
                </div>

                {/* Confirm password */}
                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="mb-2 block text-sm font-medium text-slate-700"
                  >
                    Confirm New Password
                  </label>

                  <div className="relative">

                    <LockKeyhole className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />

                    <input
                      id="confirmPassword"
                      name="confirmPassword"
                      type={
                        showConfirmPassword
                          ? "text"
                          : "password"
                      }
                      autoComplete="new-password"
                      placeholder="Confirm new password"
                      value={confirmPassword}
                      onChange={(event) =>
                        setConfirmPassword(
                          event.target.value
                        )
                      }
                      minLength={8}
                      maxLength={128}
                      required
                      disabled={isLoading || isResending}
                      className="w-full rounded-lg border border-slate-300 py-3 pl-11 pr-12 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />

                    <button
                      type="button"
                      aria-label={
                        showConfirmPassword
                          ? "Hide confirmation password"
                          : "Show confirmation password"
                      }
                      onClick={() =>
                        setShowConfirmPassword(
                          !showConfirmPassword
                        )
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-5 w-5" />
                      ) : (
                        <Eye className="h-5 w-5" />
                      )}
                    </button>

                  </div>
                </div>

                {/* Password requirements */}
                <div className="space-y-2 rounded-lg bg-slate-50 p-4">

                  <p className="text-sm font-semibold text-slate-700">
                    Password Requirements
                  </p>

                  <div
                    className={`flex items-center gap-2 text-sm ${validPassword
                      ? "text-green-600"
                      : "text-slate-500"
                      }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />

                    Between 8 and 128 characters
                  </div>

                  <div
                    className={`flex items-center gap-2 text-sm ${passwordsMatch
                      ? "text-green-600"
                      : "text-slate-500"
                      }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />

                    Passwords must match
                  </div>

                </div>

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={
                    isLoading || isResending ||
                    (otpMode && !otpReady) ||
                    !validPassword ||
                    !passwordsMatch
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />

                      Resetting Password...
                    </>
                  ) : (
                    "Reset Password"
                  )}
                </button>

              </form>

              {error && (
                <Link
                  href="/forgot-password"
                  onClick={clearRecovery}
                  className="mt-5 block text-center text-sm font-medium text-blue-600 hover:text-blue-700"
                >
                  Request a New Recovery
                </Link>
              )}

            </>
          )}

          {!isSuccess && (
            <Link
              href="/"
              onClick={clearRecovery}
              className="mt-6 flex items-center justify-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700"
            >
              <ArrowLeft className="h-4 w-4" />

              Back to Login
            </Link>
          )}

        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          TaskFlow | Team Task & Sprint Tracker
        </p>

      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}