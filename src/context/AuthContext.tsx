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
  getUserByBadgeId,
  listUsers,
  resetDemoDatabase,
  switchDemoRole,
} from "@/lib/ieds-service";

const STORAGE_KEY = "ieds_active_badge_id_v1";

interface AuthContextValue {
  user: SafeUserProfile | null;
  demoUsers: SafeUserProfile[];
  isHydrated: boolean;
  isAuthenticating: boolean;
  dataVersion: number;
  loginWithBadge: (badgeId: string, pin: string) => Promise<AuthResult>;
  switchRole: (role: UserRole) => Promise<AuthResult>;
  logout: () => void;
  resetDemo: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SafeUserProfile | null>(null);
  const [demoUsers, setDemoUsers] = useState<SafeUserProfile[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    let active = true;
    async function hydrateSession() {
      try {
        const users = await listUsers();
        if (!active) return;
        setDemoUsers(users);

        const storedBadge =
          typeof window !== "undefined"
            ? window.localStorage.getItem(STORAGE_KEY)
            : null;
        if (storedBadge) {
          const restored = await getUserByBadgeId(storedBadge);
          if (active && restored) {
            setUser(restored);
          }
        }
      } finally {
        if (active) {
          setIsHydrated(true);
        }
      }
    }
    void hydrateSession();
    return () => {
      active = false;
    };
  }, []);

  const persistUser = useCallback((profile: SafeUserProfile | null) => {
    setUser(profile);
    if (typeof window !== "undefined") {
      if (profile) {
        window.localStorage.setItem(STORAGE_KEY, profile.badge_id);
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    }
  }, []);

  const loginWithBadge = useCallback(
    async (badgeId: string, pin: string): Promise<AuthResult> => {
      setIsAuthenticating(true);
      try {
        const result = await authenticateWithBadge(badgeId, pin);
        if (result.success && result.user) {
          persistUser(result.user);
        }
        return result;
      } finally {
        setIsAuthenticating(false);
      }
    },
    [persistUser]
  );

  const switchRole = useCallback(
    async (role: UserRole): Promise<AuthResult> => {
      setIsAuthenticating(true);
      try {
        const result = await switchDemoRole(role);
        if (result.success && result.user) {
          persistUser(result.user);
        }
        return result;
      } finally {
        setIsAuthenticating(false);
      }
    },
    [persistUser]
  );

  const logout = useCallback(() => {
    persistUser(null);
  }, [persistUser]);

  const resetDemo = useCallback(async () => {
    await resetDemoDatabase();
    const users = await listUsers();
    setDemoUsers(users);
    if (user) {
      const refreshed = users.find((u) => u.badge_id === user.badge_id) ?? null;
      persistUser(refreshed);
    }
    setDataVersion((v) => v + 1);
  }, [persistUser, user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        demoUsers,
        isHydrated,
        isAuthenticating,
        dataVersion,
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
