"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  KeyRound,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import {
  Alert,
  Badge,
  buttonClass,
  Field,
  inputClass,
  Spinner,
} from "@/components/ui";

type SetupData = {
  secret: string;
  otpauth_url: string;
  qr_data_url: string;
};

type EnableData = {
  message: string;
  recovery_codes: string[];
};

export function TwoFactorSettings() {
  const { user, updateUser } = useAuth();
  const [setupData, setSetupData] = useState<SetupData | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [showDisable, setShowDisable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);

  if (!user) return null;
  const currentUser = user;
  const enabled = Boolean(currentUser.two_factor_enabled);

  async function startSetup() {
    setError("");
    setNotice("");
    setRecoveryCodes([]);
    setLoading(true);
    try {
      const data = await api<SetupData>("/api/auth/2fa/setup", {
        method: "POST",
      });
      setSetupData(data);
      setCode("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function enableTwoFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result = await api<EnableData>("/api/auth/2fa/enable", {
        method: "POST",
        body: { code: code.trim() },
      });
      setSetupData(null);
      setRecoveryCodes(result.recovery_codes);
      setCode("");
      updateUser({ ...currentUser, two_factor_enabled: true });
      setNotice(result.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function disableTwoFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result = await api<{ message: string }>("/api/auth/2fa/disable", {
        method: "POST",
        body: { password, code: disableCode.trim() },
      });
      updateUser({ ...currentUser, two_factor_enabled: false });
      setPassword("");
      setDisableCode("");
      setShowDisable(false);
      setNotice(result.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function copyRecoveryCodes() {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Two-step verification
            </h2>
            <Badge tone={enabled ? "emerald" : "amber"}>
              {enabled ? "Enabled" : "Not enabled"}
            </Badge>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Add a second check at login with an authenticator app such as Google
            Authenticator, Authy, or 1Password.
          </p>
        </div>
        {!enabled && !setupData ? (
          <button
            type="button"
            onClick={startSetup}
            className={buttonClass("primary", "sm")}
            disabled={loading}
          >
            {loading ? <Spinner className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
            Set up
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      {notice ? (
        <div className="mt-4">
          <Alert tone="success">{notice}</Alert>
        </div>
      ) : null}

      {recoveryCodes.length > 0 ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            Save these recovery codes somewhere safe
          </p>
          <p className="mt-1 text-xs text-amber-800">
            Each code can be used once if you lose access to your authenticator.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {recoveryCodes.map((recoveryCode) => (
              <code
                key={recoveryCode}
                className="rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-amber-900"
              >
                {recoveryCode}
              </code>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copyRecoveryCodes}
              className={buttonClass("secondary", "sm")}
            >
              {copied ? (
                <Check className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied ? "Copied" : "Copy codes"}
            </button>
            <button
              type="button"
              onClick={() => setRecoveryCodes([])}
              className={buttonClass("secondary", "sm")}
            >
              I saved these codes
            </button>
          </div>
        </div>
      ) : null}

      {setupData ? (
        <div className="mt-5 rounded-xl border border-stone-200 bg-stone-50 p-4">
          <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
            <Image
              src={setupData.qr_data_url}
              alt="QR code for authenticator app"
              width={176}
              height={176}
              unoptimized
              className="h-44 w-44 rounded-xl border border-stone-200 bg-white p-2"
            />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                1. Scan the QR code
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Or add this secret manually:
              </p>
              <code className="mt-2 block break-all rounded-lg border border-stone-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
                {setupData.secret}
              </code>
              <p className="mt-4 text-sm font-semibold text-slate-900">
                2. Enter the current 6-digit code
              </p>
              <form onSubmit={enableTwoFactor} className="mt-2 space-y-3">
                <Field label="Authentication code" htmlFor="two_factor_enable_code">
                  <input
                    id="two_factor_enable_code"
                    className={inputClass}
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    required
                    minLength={6}
                    maxLength={6}
                    placeholder="123456"
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    className={buttonClass("primary", "sm")}
                    disabled={loading}
                  >
                    {loading ? <Spinner className="h-4 w-4" /> : null}
                    Enable two-step verification
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSetupData(null);
                      setCode("");
                    }}
                    className={buttonClass("secondary", "sm")}
                    disabled={loading}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {enabled && !showDisable ? (
        <div className="mt-5">
          <button
            type="button"
            onClick={() => {
              setShowDisable(true);
              setError("");
              setNotice("");
            }}
            className={buttonClass("secondary", "sm")}
          >
            <ShieldOff className="h-4 w-4" />
            Disable two-step verification
          </button>
        </div>
      ) : null}

      {enabled && showDisable ? (
        <form
          onSubmit={disableTwoFactor}
          className="mt-5 space-y-4 rounded-xl border border-stone-200 bg-stone-50 p-4"
        >
          <p className="text-sm font-semibold text-slate-900">
            Confirm with your password and a current code or recovery code.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Password" htmlFor="two_factor_disable_password">
              <input
                id="two_factor_disable_password"
                type="password"
                className={inputClass}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
                minLength={8}
              />
            </Field>
            <Field label="Authentication or recovery code" htmlFor="two_factor_disable_code">
              <input
                id="two_factor_disable_code"
                className={inputClass}
                value={disableCode}
                onChange={(event) => setDisableCode(event.target.value)}
                autoComplete="one-time-code"
                required
                minLength={6}
                maxLength={64}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className={buttonClass("primary", "sm")}
              disabled={loading}
            >
              {loading ? <Spinner className="h-4 w-4" /> : null}
              Disable
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDisable(false);
                setPassword("");
                setDisableCode("");
              }}
              className={buttonClass("secondary", "sm")}
              disabled={loading}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
