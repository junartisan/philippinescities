import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ui";
import { privateMetadata } from "@/lib/seo";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = privateMetadata("Create an account", "/register");

export default function RegisterPage() {
  return (
    <Suspense fallback={<PageLoader label="Loading sign up…" />}>
      <RegisterForm />
    </Suspense>
  );
}
