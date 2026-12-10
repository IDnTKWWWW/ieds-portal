"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { AuthResult, SafeUserProfile, UserRole } from "@/types/ieds";
import {
  authenticateWithBadge,
  getActiveSessionUser,
  listUsers,
  logoutSession,
  resetDemoDatabase,
  switchDemoRole,
} from "@/lib/ieds-service";
import { extractErrorMessage } from "@/lib/format";
import { sortUsersByGateOrder } from "@/lib/rbac";

const LEGACY_STORAGE_KEY = "ieds_active_badge_id_v1";

interface AuthContextValue {
  user: SafeUserProfile | null;
  demoUsers: SafeUserProfile[];
  isHydrated: boolean;
  isAuthenticating: boolean;
  authError: string | null;
  dataVersion: number;
  retryHydration: () => Promise<void>;
  loginWithBadge: (badgeId: string, pin: string) => Promise<AuthResult>;
  switchRole: (role: UserRole) => Promise<AuthResult>;
  logout: () => Promise<void>;
  resetDemo: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUserProfile | null>(null);
  const [demoUsers, setDemoUsers] = useState<SafeUserProfile[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const retryHydration = useCallback(async () => {
    setAuthError(null);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
      const [users, activeSessionUser] = await Promise.all([
        listUsers(),
        getActiveSessionUser(),
      ]);
      setDemoUsers(sortUsersByGateOrder(users));
      setUser(activeSessionUser);
    } catch (err) {
      setAuthError(
        extractErrorMessage(
          err,
          "Unable to reach the authentication database. Check connectivity and retry."
        )
      );
    } finally {
      setIsHydrated(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    void Promise.all([listUsers(), getActiveSessionUser()])
      .then(([users, activeSessionUser]) => {
        if (!active) return;
        setDemoUsers(sortUsersByGateOrder(users));
        setUser(activeSessionUser);
        setAuthError(null);
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(
          extractErrorMessage(
            err,
            "Unable to reach the authentication database. Check connectivity and retry."
          )
        );
      })
      .finally(() => {
        if (active) setIsHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const loginWithBadge = useCallback(
    async (badgeId: string, pin: string): Promise<AuthResult> => {
      setIsAuthenticating(true);
      try {
        const result = await authenticateWithBadge(badgeId, pin);
        if (result.success && result.user) {
          setUser(result.user);
          setAuthError(null);
        }
        return result;
      } catch (err) {
        return {
          success: false,
          error: extractErrorMessage(
            err,
            "Authentication service did not respond. Retry in a moment."
          ),
        };
      } finally {
        setIsAuthenticating(false);
      }
    },
    []
  );

  const switchRole = useCallback(
    async (role: UserRole): Promise<AuthResult> => {
      setIsAuthenticating(true);
      try {
        const result = await switchDemoRole(role);
        if (result.success && result.user) {
          setUser(result.user);
          setAuthError(null);
        }
        return result;
      } catch (err) {
        return {
          success: false,
          error: extractErrorMessage(
            err,
            "Unable to switch CAC session due to a database error."
          ),
        };
      } finally {
        setIsAuthenticating(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } catch {
      // Always clear local UI state even if cookie clear request fails
    } finally {
      setUser(null);
    }
  }, []);

  const resetDemo = useCallback(async () => {
    await resetDemoDatabase();
    const [users, activeSessionUser] = await Promise.all([
      listUsers(),
      getActiveSessionUser(),
    ]);
    setDemoUsers(sortUsersByGateOrder(users));
    setUser(activeSessionUser);
    setDataVersion((v) => v + 1);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        demoUsers,
        isHydrated,
        isAuthenticating,
        authError,
        dataVersion,
        retryHydration,
        loginWithBadge,
        switchRole,
        logout,
        resetDemo,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider />");
  }
  return ctx;
}
