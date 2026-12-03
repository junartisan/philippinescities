import type { Metadata } from "next";
import { Suspense } from "react";
import { privateMetadata } from "@/lib/seo";
import { ResetPasswordClient } from "./reset-password-client";

export const metadata: Metadata = privateMetadata(
  "Reset password",
  "/reset-password",
);

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordClient />
    </Suspense>
  );
}
