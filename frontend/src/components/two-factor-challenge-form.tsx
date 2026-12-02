"use client";

import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import {
  Alert,
  buttonClass,
  Field,
  inputClass,
  Spinner,
} from "@/components/ui";

export function TwoFactorChallengeForm({
  challengeToken,
  onVerified,
  onCancel,
}: {
  challengeToken: string;
  onVerified: () => void;
  onCancel?: () => void;
}) {
  const { verifyTwoFactor } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await verifyTwoFactor(challengeToken, code.trim());
      onVerified();
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      <Field
        label="Authentication code"
        htmlFor="two_factor_code"
        hint="Enter the 6-digit code from your authenticator app, or one of your recovery codes."
      >
        <input
          id="two_factor_code"
          className={inputClass}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="one-time-code"
          inputMode="text"
          autoFocus
          required
          minLength={6}
          maxLength={64}
          placeholder="123456"
        />
      </Field>
      <button
        type="submit"
        className={buttonClass("primary", "md", "w-full")}
        disabled={submitting}
      >
        {submitting ? (
          <Spinner className="h-4 w-4" />
        ) : (
          <ShieldCheck className="h-4 w-4" />
        )}
        Verify and continue
      </button>
      {onCancel ? (
        <button
          type="button"
          onClick={onCancel}
          className={buttonClass("secondary", "md", "w-full")}
          disabled={submitting}
        >
          Use a different account
        </button>
      ) : null}
    </form>
  );
}
