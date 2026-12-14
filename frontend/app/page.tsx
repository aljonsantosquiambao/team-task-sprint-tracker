"use client";

import { useState, useEffect, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Eye,
  EyeOff,
  CheckCircle2,
  ListTodo,
} from "lucide-react";

import OtpInput from "@/components/auth/OtpInput";
import { useOtpCountdown } from "@/hooks/useOtpCountdown";
import { useAuth } from "@/context/AuthContext";

export default function LoginPage() {
  const router = useRouter();

  const {
    login,
    pendingLoginOtp,
    verifyLoginOtp,
    resendLoginOtp,
    cancelLoginOtp,
    user,
    isLoading,
    isAuthenticated,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [otp, setOtp] = useState("");
  const [resendPassword, setResendPassword] = useState("");
  const {
    isActive, isExpired, canResend, expirationLabel,
    resendLabel, startCountdown, resetCountdown,
  } = useOtpCountdown();

  // Redirect authenticated users to the dashboard
  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace("/dashboard");
    }
  }, [isLoading, isAuthenticated, user, router]);

  // Display account security notifications
  useEffect(() => {
    let cancelled = false;

    const notifications = [
      {
        key: "passwordChanged",
        message:
          "Password changed successfully. Please sign in using your new password.",
      },
      {
        key: "emailVerified",
        message:
          "Your email address has been successfully verified. Please sign in again to continue.",
      },
      {
        key: "otpSettingsChanged",
        message:
          "Your email OTP security settings have been updated. Please sign in again.",
      },
      {
        key: "passwordReset",
        message:
          "Password reset successfully. Please sign in using your new password.",
      },
      {
        key: "sessionExpired",
        message:
          "Your session has expired or is no longer valid. Please sign in again to continue.",
      },
    ];

    function displayNotification() {
      if (cancelled) {
        return;
      }

      const params = new URLSearchParams(
        window.location.search
      );

      const notification = notifications.find(
        ({ key }) => params.get(key) === "true"
      );

      if (!notification) {
        return;
      }

      setSuccess(notification.message);

      notifications.forEach(({ key }) => {
        params.delete(key);
      });

      const query = params.toString();

      window.history.replaceState(
        window.history.state,
        "",
        query ? `/?${query}` : "/"
      );
    }

    queueMicrotask(displayNotification);

    return () => {
      cancelled = true;
    };
  }, []);


  // Handle login submission
  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (isSubmitting || isLoading) {
      return;
    }

    setError("");
    setSuccess("");
    setIsSubmitting(true);

    try {
      const response = await login({
        email: email.trim(),
        password,
      });

      setPassword("");
      setShowPassword(false);
      if (response.otp_required) {
        setOtp("");
        startCountdown(response.expires_at, response.resend_after_seconds);
      }
    } catch {
      setError(
        "Unable to sign in. Please check your credentials and try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !isActive || isExpired || !/^[0-9]{6}$/.test(otp)) return;
    setError("");
    setSuccess("");
    setIsSubmitting(true);
    try {
      await verifyLoginOtp(otp);
      setOtp("");
      setResendPassword("");
      resetCountdown();
    } catch {
      setError("Unable to verify the code. Check your code or sign in again.");
      setOtp("");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !canResend || !resendPassword) return;
    setError("");
    setSuccess("");
    setIsSubmitting(true);
    try {
      const response = await resendLoginOtp(resendPassword);
      setOtp("");
      startCountdown(response.expires_at, response.resend_after_seconds);
      setSuccess("A new verification code has been sent.");
    } catch {
      setError("Unable to resend the code. Check your password, wait, or sign in again.");
    } finally {
      setResendPassword("");
      setIsSubmitting(false);
    }
  }

  function handleCancelOtp() {
    cancelLoginOtp();
    resetCountdown();
    setOtp("");
    setPassword("");
    setResendPassword("");
    setError("");
    setSuccess("");
  }

  return (
    <main className="flex min-h-screen bg-white">

      {/* Branding panel */}
      <section className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-[#101827] p-12 text-white lg:flex">

        {/* Background decoration */}
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-blue-500/10 blur-3xl" />

        <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-indigo-500/10 blur-3xl" />

        {/* Application branding */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600">
            <ListTodo size={25} />
          </div>

          <span className="text-lg font-semibold tracking-tight">
            TaskFlow
          </span>
        </div>

        {/* Application introduction */}
        <div className="relative z-10 max-w-lg">

          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-blue-400">
            Team Task & Sprint Tracker
          </p>

          <h1 className="text-5xl font-bold leading-tight tracking-tight">
            Bring your team&apos;s work together.
          </h1>

          <p className="mt-6 max-w-md text-lg leading-8 text-slate-400">
            Plan projects, organize tasks, and keep
            everyone moving toward shared goals with
            one simple workspace.
          </p>

          {/* Application features */}
          <div className="mt-10 space-y-5">
            {[
              "Keep track of team progress",
              "Organize work by priority",
              "Stay on top of deadlines",
            ].map((item) => (
              <div
                key={item}
                className="flex items-center gap-3"
              >
                <CheckCircle2
                  className="shrink-0 text-blue-400"
                  size={20}
                />

                <span className="text-sm text-slate-300">
                  {item}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Copyright */}
        <p className="relative z-10 text-sm text-slate-500">
          &copy; 2026 TaskFlow. All rights reserved.
        </p>
      </section>

      {/* Login form panel */}
      <section className="flex min-h-screen w-full items-center justify-center px-6 py-12 lg:w-1/2 lg:px-12">

        <div className="w-full max-w-md">

          {/* Mobile branding */}
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
              <ListTodo size={23} />
            </div>

            <span className="text-lg font-bold text-slate-900">
              TaskFlow
            </span>
          </div>

          {pendingLoginOtp ? (
            <div className="space-y-5">
              <div>
                <p className="mb-3 text-sm font-semibold text-blue-600">SECURE SIGN IN</p>
                <h2 className="text-3xl font-bold tracking-tight text-slate-900">Two-Step Verification</h2>
                <p className="mt-3 text-sm leading-6 text-slate-500">
                  Enter the six-digit code sent to your registered email address.
                </p>
              </div>
              {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
              {success && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{success}</div>}
              <form onSubmit={handleVerify} className="space-y-4">
                <OtpInput value={otp} onChange={setOtp} length={6} disabled={isSubmitting || isExpired || !isActive} error={!!error} />
                <p className="text-center text-sm text-slate-500">
                  {!isActive || isExpired ? "Start a new sign-in to request a code." : `Code expires in ${expirationLabel}`}
                </p>
                <button type="submit" disabled={isSubmitting || !isActive || isExpired || otp.length !== 6} className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                  {isSubmitting ? "Please wait..." : "Verify and Sign In"}
                </button>
              </form>
              {canResend ? (
                <form onSubmit={handleResend} className="space-y-3 border-t border-slate-200 pt-4">
                  <label htmlFor="resend-password" className="block text-sm font-medium text-slate-700">Re-enter your password to resend the code</label>
                  <input id="resend-password" type="password" autoComplete="current-password" required maxLength={128} value={resendPassword} disabled={isSubmitting} onChange={(event) => setResendPassword(event.target.value)} className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm text-slate-900" />
                  <button type="submit" disabled={isSubmitting || !resendPassword} className="w-full rounded-lg border border-blue-600 px-4 py-3 text-sm font-semibold text-blue-600 disabled:opacity-60">Resend code</button>
                </form>
              ) : isActive && !isExpired ? (
                <p className="text-center text-sm text-slate-500">Resend available in {resendLabel}</p>
              ) : null}
              <button type="button" onClick={handleCancelOtp} disabled={isSubmitting} className="w-full text-sm font-semibold text-blue-600 disabled:opacity-60">Back to Sign In</button>
            </div>
          ) : (
            <>
              {/* Login heading */}
              <div className="mb-8">

                <p className="mb-3 text-sm font-semibold text-blue-600">
                  WELCOME BACK
                </p>

                <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                  Sign in to your account
                </h2>

                <p className="mt-3 text-sm leading-6 text-slate-500">
                  Enter your credentials to access your
                  team workspace.
                </p>
              </div>

              {/* Authentication form */}
              <form
                onSubmit={handleSubmit}
                className="space-y-5"
              >

                {/* Account security notification */}
                {success && (
                  <div
                    role="status"
                    className="flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
                  >
                    <CheckCircle2
                      size={20}
                      className="shrink-0"
                    />

                    <span>{success}</span>
                  </div>
                )}

                {/* Authentication error */}
                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  >
                    {error}
                  </div>
                )}

                {/* Email address */}
                <div>
                  <label
                    htmlFor="email"
                    className="mb-2 block text-sm font-medium text-slate-700"
                  >
                    Email address
                  </label>

                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={255}
                    disabled={isSubmitting}
                    value={email}
                    onChange={(event) =>
                      setEmail(event.target.value)
                    }
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 disabled:opacity-60"
                  />
                </div>

                {/* Password */}
                <div>

                  <div className="mb-2 flex items-center justify-between">

                    <label
                      htmlFor="password"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Password
                    </label>

                    {/* Forgot password link */}
                    <Link
                      href="/forgot-password"
                      className="text-sm font-medium text-blue-600 transition hover:text-blue-700 hover:underline"
                    >
                      Forgot Password?
                    </Link>
                  </div>

                  <div className="relative">

                    <input
                      id="password"
                      name="password"
                      type={
                        showPassword ? "text" : "password"
                      }
                      autoComplete="current-password"
                      required
                      maxLength={128}
                      disabled={isSubmitting}
                      value={password}
                      onChange={(event) =>
                        setPassword(event.target.value)
                      }
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-slate-200 bg-white px-4 py-3 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 disabled:opacity-60"
                    />

                    {/* Password visibility toggle */}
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
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-600 disabled:opacity-60"
                    >
                      {showPassword ? (
                        <EyeOff size={19} />
                      ) : (
                        <Eye size={19} />
                      )}
                    </button>
                  </div>
                </div>

                {/* Login button */}
                <button
                  type="submit"
                  disabled={isSubmitting || isLoading}
                  className="flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting
                    ? "Signing in..."
                    : "Sign in"}
                </button>
              </form>

              {/* Registration link */}
              <p className="mt-8 text-center text-sm text-slate-500">
                Don&apos;t have an account?{" "}

                <Link
                  href="/register"
                  className="font-semibold text-blue-600 hover:text-blue-700"
                >
                  Create an account
                </Link>
              </p>

            </>
          )}

          {/* Footer */}
          <p className="mt-12 text-center text-xs text-slate-400">
            Secure access powered by Team Task & Sprint
            Tracker
          </p>

        </div>
      </section>
    </main>
  );
}
