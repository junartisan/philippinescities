"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { AuthShell } from "@/components/auth-shell";
import { OAuthButtons } from "@/components/oauth-buttons";
import { TwoFactorChallengeForm } from "@/components/two-factor-challenge-form";
import {
  Alert,
  buttonClass,
  Field,
  inputClass,
  Spinner,
} from "@/components/ui";
import { safeNextPath } from "@/lib/utils";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, login } = useAuth();
  const next = safeNextPath(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [challengeToken, setChallengeToken] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, next, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const result = await login(email.trim(), password);
      if (result.mfaRequired && result.challengeToken) {
        setChallengeToken(result.challengeToken);
        setPassword("");
        setSubmitting(false);
        return;
      }
      router.push(next);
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
          <p>
            Lost your authenticator? Use a recovery code above or{" "}
            <button
              type="button"
              onClick={() => setChallengeToken("")}
              className="font-semibold text-emerald-700 hover:text-emerald-800"
            >
              start over
            </button>
            .
          </p>
        }
      >
        <TwoFactorChallengeForm
          challengeToken={challengeToken}
          onVerified={() => router.push(next)}
          onCancel={() => setChallengeToken("")}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to manage your listings and leave reviews."
      footer={
        <p>
          New to Philippines Cities?{" "}
          <Link
            href={`/register?next=${encodeURIComponent(next)}`}
            className="font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Create an account
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <Alert>
            <div className="space-y-1">
              <p>{error}</p>
              {error.toLowerCase().includes("confirm your email") ? (
                <Link
                  href={`/resend-verification?email=${encodeURIComponent(email.trim())}`}
                  className="font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  Resend confirmation email
                </Link>
              ) : null}
            </div>
          </Alert>
        ) : null}
        <Field label="Email address" htmlFor="email">
          <input
            id="email"
            type="email"
            autoComplete="email"
            className={inputClass}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
          />
        </Field>
        <Field label="Password" htmlFor="password">
          <div className="space-y-2">
            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className={`${inputClass} pr-12`}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Your password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                title={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:bg-stone-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <div className="text-right">
              <Link
                href={`/forgot-password?email=${encodeURIComponent(email.trim())}`}
                className="text-sm font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Forgot password?
              </Link>
            </div>
          </div>
        </Field>
        <button
          type="submit"
          className={buttonClass("primary", "md", "w-full")}
          disabled={submitting}
        >
          {submitting ? <Spinner className="h-4 w-4" /> : null}
          Log in
        </button>
      </form>
      <OAuthButtons next={next} />
    </AuthShell>
  );
}
