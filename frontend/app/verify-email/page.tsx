
"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Loader2,
  MailCheck,
  ListTodo,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";

const verificationSteps = [
  "Sign in to your TaskFlow account.",
  "Navigate to My Profile.",
  "Open the Account Security section.",
  "Enter your current password and request a verification code.",
  "Enter the six-digit code sent to your email and confirm your current password.",
];

export default function VerifyEmailPage() {
  const { user, isAuthenticated, isLoading } = useAuth();

  const isVerified =
    isAuthenticated && user?.is_email_verified === true;

  // Remove obsolete verification tokens from the URL.
  useEffect(() => {
    const url = new URL(window.location.href);

    if (url.searchParams.has("token")) {
      url.searchParams.delete("token");

      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`
      );
    }
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">

        {/* TaskFlow Branding */}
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

        {/* Email Verification Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">

          {isLoading ? (
            <div
              role="status"
              className="flex flex-col items-center py-8"
            >
              <Loader2 className="mb-4 h-10 w-10 animate-spin text-blue-600" />

              <p className="text-sm text-slate-500">
                Checking account status...
              </p>
            </div>
          ) : isVerified ? (
            <>
              <CheckCircle2 className="mx-auto mb-5 h-16 w-16 text-green-600" />

              <h2 className="text-2xl font-bold text-slate-900">
                Email Already Verified
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                Your email address has already been verified.
                You can manage your account security settings
                from My Profile.
              </p>

              <div className="mt-6 rounded-lg border border-green-200 bg-green-50 p-4">
                <div className="flex items-center justify-center gap-2 text-sm font-medium text-green-700">
                  <ShieldCheck size={18} />
                  Verified Email Address
                </div>

                <p className="mt-2 break-all text-sm text-green-700">
                  {user?.email}
                </p>
              </div>

              <Link
                href="/profile"
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700"
              >
                Go to My Profile
                <ArrowRight size={18} />
              </Link>

              <Link
                href="/dashboard"
                className="mt-4 inline-block text-sm font-medium text-slate-500 transition hover:text-blue-600"
              >
                Back to Dashboard
              </Link>
            </>
          ) : (
            <>
              <MailCheck className="mx-auto mb-5 h-16 w-16 text-blue-600" />

              <h2 className="text-2xl font-bold text-slate-900">
                Verify Your Email
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-500">
                TaskFlow now uses secure six-digit email
                verification codes instead of email
                verification links.
              </p>

              {/* Verification Instructions */}
              <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-4 text-left">

                <h3 className="flex items-center gap-2 text-sm font-semibold text-blue-900">
                  <ShieldCheck size={18} />
                  How to verify your email
                </h3>

                <ol className="mt-4 space-y-3">
                  {verificationSteps.map((step, index) => (
                    <li
                      key={step}
                      className="flex items-start gap-3"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                        {index + 1}
                      </span>

                      <span className="text-sm leading-6 text-blue-800">
                        {step}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Security Reminder */}
              <p className="mt-5 text-xs leading-5 text-slate-500">
                Never share your verification code or
                password with anyone. You will be required
                to sign in again after successfully
                verifying your email address.
              </p>

              {/* Navigation */}
              <Link
                href={isAuthenticated ? "/profile" : "/"}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700"
              >
                {isAuthenticated
                  ? "Go to My Profile"
                  : "Continue to Sign In"}

                <ArrowRight size={18} />
              </Link>

              {isAuthenticated && (
                <Link
                  href="/dashboard"
                  className="mt-4 inline-block text-sm font-medium text-slate-500 transition hover:text-blue-600"
                >
                  Back to Dashboard
                </Link>
              )}
            </>
          )}

        </div>

        {/* Footer */}
        <p className="mt-6 text-center text-xs text-slate-400">
          TaskFlow | Team Task & Sprint Tracker
        </p>

      </div>
    </main>
  );
}
