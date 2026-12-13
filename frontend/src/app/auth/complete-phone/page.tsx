"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { AuthShell } from "@/components/auth-shell";
import { MobileNumberInput } from "@/components/mobile-numbers";
import { TwoFactorChallengeForm } from "@/components/two-factor-challenge-form";
import {
  Alert,
  buttonClass,
  Field,
  PageLoader,
  Spinner,
} from "@/components/ui";
import { normalizePhilippineMobile, PH_MOBILE_ERROR } from "@/lib/phone";
import { safeNextPath } from "@/lib/utils";

function CompletePhoneInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { completeOAuthPhone } = useAuth();
  const token = searchParams.get("token") ?? "";
  const next = safeNextPath(searchParams.get("next"));
  const loginHref = `/login?next=${encodeURIComponent(next)}`;

  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [challengeToken, setChallengeToken] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      setError(
        "This mobile number request expired. Please sign in with your provider again.",
      );
      return;
    }
    const mobile = normalizePhilippineMobile(phone);
    if (!mobile) {
      setError(PH_MOBILE_ERROR);
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const result = await completeOAuthPhone(token, mobile);
      if (result.mfaRequired && result.challengeToken) {
        setChallengeToken(result.challengeToken);
        return;
      }
      router.replace(next);
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  }

  if (challengeToken) {
    return (
      <AuthShell
        title="Two-step verification"
        subtitle="Confirm the sign-in with your authenticator app."
        footer={
          <Link
            href={loginHref}
            className="font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Use a different account
          </Link>
        }
      >
        <TwoFactorChallengeForm
          challengeToken={challengeToken}
          onVerified={() => router.replace(next)}
          onCancel={() => router.replace(loginHref)}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Add your mobile number"
      subtitle="Your social sign-in worked. Add a Philippine mobile number to finish setting up your account."
      footer={
        <p>
          Signed in with the wrong account?{" "}
          <Link
            href={loginHref}
            className="font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Log in instead
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!token ? (
          <Alert>
            This mobile number request expired. Please sign in with your
            provider again.
          </Alert>
        ) : null}
        {error ? <Alert>{error}</Alert> : null}
        <Field
          label="Mobile number"
          htmlFor="phone"
          hint="Required. Enter the 10 digits after +63."
        >
          <MobileNumberInput id="phone" value={phone} onChange={setPhone} />
        </Field>
        <p className="text-xs text-slate-500">
          You can add more mobile numbers later from your profile.
        </p>
        <button
          type="submit"
          className={buttonClass("primary", "md", "w-full")}
          disabled={submitting || !token}
        >
          {submitting ? <Spinner className="h-4 w-4" /> : null}
          Finish sign-in
        </button>
      </form>
    </AuthShell>
  );
}

export default function CompletePhonePage() {
  return (
    <Suspense fallback={<PageLoader label="Loading sign-in…" />}>
      <CompletePhoneInner />
    </Suspense>
  );
}
