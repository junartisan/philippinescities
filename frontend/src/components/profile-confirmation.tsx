"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { api, errorMessage } from "@/lib/api";
import { Alert, buttonClass, Field, inputClass } from "@/components/ui";

const STORAGE_KEY = "philippines_cities_profile_confirmation";

type StoredConfirmation = {
  token: string;
  expiresAt: number;
};

type ProfileConfirmationContextValue = {
  ensureConfirmation: () => Promise<string>;
  clearConfirmation: () => void;
};

const ProfileConfirmationContext = createContext<
  ProfileConfirmationContextValue | undefined
>(undefined);

function readStoredConfirmation(): StoredConfirmation | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredConfirmation>;
    if (
      typeof parsed.token !== "string" ||
      typeof parsed.expiresAt !== "number" ||
      parsed.expiresAt <= Date.now()
    ) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return { token: parsed.token, expiresAt: parsed.expiresAt };
  } catch {
    window.sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

function storeConfirmation(value: StoredConfirmation): void {
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
}

export function ProfileConfirmationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const pendingRef = useRef<{
    resolve: (token: string) => void;
    reject: (reason: Error) => void;
  } | null>(null);

  const clearConfirmation = useCallback(() => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const ensureConfirmation = useCallback((): Promise<string> => {
    const stored = readStoredConfirmation();
    if (stored) return Promise.resolve(stored.token);
    return new Promise<string>((resolve, reject) => {
      pendingRef.current?.reject(
        new Error("Profile confirmation was replaced by a new request."),
      );
      pendingRef.current = { resolve, reject };
      setPassword("");
      setError("");
      setOpen(true);
    });
  }, []);

  function cancel() {
    pendingRef.current?.reject(new Error("Profile confirmation cancelled."));
    pendingRef.current = null;
    setOpen(false);
    setSubmitting(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const result = await api<{ token: string; expires_at: string }>(
        "/api/auth/confirm-password",
        {
          method: "POST",
          body: { password },
        },
      );
      const stored: StoredConfirmation = {
        token: result.token,
        expiresAt: new Date(result.expires_at).getTime(),
      };
      storeConfirmation(stored);
      pendingRef.current?.resolve(stored.token);
      pendingRef.current = null;
      setOpen(false);
      setPassword("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ProfileConfirmationContext.Provider
      value={{ ensureConfirmation, clearConfirmation }}
    >
      {children}
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-confirmation-title"
            className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl"
          >
            <h2
              id="profile-confirmation-title"
              className="text-lg font-semibold text-slate-900"
            >
              Confirm your password
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Enter your password to edit your profile. This confirmation lasts
              for 10 minutes in this browser tab.
            </p>
            <form onSubmit={submit} className="mt-5 space-y-4">
              {error ? <Alert>{error}</Alert> : null}
              <Field label="Password" htmlFor="profile-confirmation-password">
                <input
                  id="profile-confirmation-password"
                  type="password"
                  className={inputClass}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  autoFocus
                  required
                />
              </Field>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={cancel}
                  className={buttonClass("secondary", "sm")}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={buttonClass("primary", "sm")}
                  disabled={submitting || !password}
                >
                  {submitting ? "Confirming…" : "Confirm"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </ProfileConfirmationContext.Provider>
  );
}

export function useProfileConfirmation(): ProfileConfirmationContextValue {
  const context = useContext(ProfileConfirmationContext);
  if (!context) {
    throw new Error(
      "useProfileConfirmation must be used within a ProfileConfirmationProvider",
    );
  }
  return context;
}
