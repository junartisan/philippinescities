import type { Metadata } from "next";
import { Suspense } from "react";
import { privateMetadata } from "@/lib/seo";
import { ForgotPasswordClient } from "./forgot-password-client";

export const metadata: Metadata = privateMetadata(
  "Forgot password",
  "/forgot-password",
);

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordClient />
    </Suspense>
  );
}
