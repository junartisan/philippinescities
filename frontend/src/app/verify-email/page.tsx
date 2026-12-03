import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { privateMetadata } from "@/lib/seo";
import { VerifyEmailClient } from "./verify-email-client";

export const metadata: Metadata = privateMetadata("Verify email", "/verify-email");

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<PageLoader label="Confirming your email…" />}>
      <VerifyEmailClient />
    </Suspense>
  );
}
