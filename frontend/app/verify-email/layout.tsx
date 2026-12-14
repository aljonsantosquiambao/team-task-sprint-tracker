import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Verify Email | TaskFlow",
  description: "Verify your TaskFlow email address.",
  referrer: "no-referrer",
  robots: {
    index: false,
    follow: false,
  },
};

export default function VerifyEmailLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}