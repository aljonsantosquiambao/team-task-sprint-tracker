"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

interface OtpCountdownState {
  expiresAt: number;
  resendAvailableAt: number;
}

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(
    remainingSeconds
  ).padStart(2, "0")}`;
}

export function useOtpCountdown() {
  const [countdown, setCountdown] =
    useState<OtpCountdownState | null>(null);

  const [now, setNow] = useState(0);

  // Start or restart the OTP countdown.
  const startCountdown = useCallback(
    (
      expiresAt: string,
      resendAfterSeconds: number
    ) => {
      const currentTime = Date.now();
      const expirationTime = Date.parse(expiresAt);

      if (
        !Number.isFinite(expirationTime) ||
        !Number.isFinite(resendAfterSeconds) ||
        resendAfterSeconds < 0
      ) {
        throw new Error(
          "Invalid OTP countdown configuration."
        );
      }

      setNow(currentTime);

      setCountdown({
        expiresAt: expirationTime,
        resendAvailableAt:
          currentTime + resendAfterSeconds * 1000,
      });
    },
    []
  );

  // Clear the current countdown.
  const resetCountdown = useCallback(() => {
    setCountdown(null);
    setNow(0);
  }, []);

  // Update the current time while a challenge exists.
  useEffect(() => {
    if (!countdown) {
      return;
    }

    const updateTime = () => {
      setNow(Date.now());
    };

    const intervalId = window.setInterval(
      updateTime,
      1000
    );

    window.addEventListener("focus", updateTime);

    document.addEventListener(
      "visibilitychange",
      updateTime
    );

    return () => {
      window.clearInterval(intervalId);

      window.removeEventListener(
        "focus",
        updateTime
      );

      document.removeEventListener(
        "visibilitychange",
        updateTime
      );
    };
  }, [countdown]);

  // Remaining OTP validity in seconds.
  const expiresIn = countdown
    ? Math.max(
        0,
        Math.ceil(
          (countdown.expiresAt - now) / 1000
        )
      )
    : 0;

  // Remaining resend cooldown in seconds.
  const resendIn = countdown
    ? Math.max(
        0,
        Math.ceil(
          (countdown.resendAvailableAt - now) / 1000
        )
      )
    : 0;

  const isActive = countdown !== null;

  const isExpired =
    isActive && expiresIn === 0;

  const canResend =
    isActive &&
    !isExpired &&
    resendIn === 0;

  return {
    isActive,
    isExpired,
    canResend,

    expiresIn,
    resendIn,

    expirationLabel: formatCountdown(expiresIn),
    resendLabel: formatCountdown(resendIn),

    startCountdown,
    resetCountdown,
  };
}