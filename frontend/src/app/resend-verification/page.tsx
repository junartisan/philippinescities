import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { privateMetadata } from "@/lib/seo";
import { ResendVerificationClient } from "./resend-verification-client";

export const metadata: Metadata = privateMetadata(
  "Resend verification",
  "/resend-verification",
);

export default function ResendVerificationPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading…" />}>
      <ResendVerificationClient />
    </Suspense>
  );
}
