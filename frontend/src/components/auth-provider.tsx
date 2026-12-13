"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  api,
  clearToken,
  getToken,
  setToken,
} from "@/lib/api";
import type { User } from "@/lib/types";

interface RegisterInput {
  email: string;
  password: string;
  full_name: string;
  phone: string;
  turnstile_token?: string;
}

interface RegisterResponse {
  message: string;
  email: string;
}

interface LoginApiResponse {
  access_token?: string | null;
  mfa_required?: boolean;
  challenge_token?: string | null;
  phone_required?: boolean;
  phone_token?: string | null;
}

export interface LoginResult {
  mfaRequired: boolean;
  challengeToken?: string;
  phoneRequired?: boolean;
  phoneToken?: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  oauthLogin: (code: string) => Promise<LoginResult>;
  completeOAuthPhone: (phoneToken: string, phone: string) => Promise<LoginResult>;
  verifyTwoFactor: (challengeToken: string, code: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<RegisterResponse>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api<User>("/api/auth/me");
      setUser(me);
    } catch {
      clearToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshUser();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshUser]);

  useEffect(() => {
    function handleUnauthorized() {
      setUser(null);
    }
    window.addEventListener("philippines-cities:unauthorized", handleUnauthorized);
    return () =>
      window.removeEventListener("philippines-cities:unauthorized", handleUnauthorized);
  }, []);

  const finishLogin = useCallback(async (result: LoginApiResponse) => {
    if (result.mfa_required && result.challenge_token) {
      return {
        mfaRequired: true,
        challengeToken: result.challenge_token,
      };
    }
    if (!result.access_token) {
      throw new Error("Unable to complete sign-in. Please try again.");
    }
    setToken(result.access_token);
    const me = await api<User>("/api/auth/me");
    setUser(me);
    setLoading(false);
    return { mfaRequired: false };
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await api<LoginApiResponse>("/api/auth/login", {
        method: "POST",
        form: { username: email, password },
        auth: false,
      });
      return finishLogin(result);
    },
    [finishLogin],
  );

  const oauthLogin = useCallback(
    async (code: string) => {
      const result = await api<LoginApiResponse>("/api/auth/oauth/exchange", {
        method: "POST",
        body: { code },
        auth: false,
      });
      if (result.phone_required) {
        if (!result.phone_token) {
          throw new Error("Unable to complete sign-in. Please try again.");
        }
        return {
          mfaRequired: false,
          phoneRequired: true,
          phoneToken: result.phone_token,
        };
      }
      return finishLogin(result);
    },
    [finishLogin],
  );

  const completeOAuthPhone = useCallback(
    async (phoneToken: string, phone: string) => {
      const result = await api<LoginApiResponse>(
        "/api/auth/oauth/complete-phone",
        {
          method: "POST",
          body: { phone_token: phoneToken, phone },
          auth: false,
        },
      );
      return finishLogin(result);
    },
    [finishLogin],
  );

  const verifyTwoFactor = useCallback(async (challengeToken: string, code: string) => {
    const result = await api<{ access_token: string }>("/api/auth/2fa/verify", {
      method: "POST",
      body: { challenge_token: challengeToken, code },
      auth: false,
    });
    setToken(result.access_token);
    const me = await api<User>("/api/auth/me");
    setUser(me);
    setLoading(false);
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    return api<RegisterResponse>("/api/auth/register", {
      method: "POST",
      body: input,
      auth: false,
    });
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  const updateUser = useCallback((nextUser: User) => {
    setUser(nextUser);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      oauthLogin,
      completeOAuthPhone,
      verifyTwoFactor,
      register,
      logout,
      refreshUser,
      updateUser,
    }),
    [
      user,
      loading,
      login,
      oauthLogin,
      completeOAuthPhone,
      verifyTwoFactor,
      register,
      logout,
      refreshUser,
      updateUser,
    ],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
