import React, { createContext, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

const GUEST_STORAGE_KEY = "ssp_guest_user_id";
const LOCAL_USERS_KEY = "ssp_local_users";
const ACTIVE_LOCAL_USER_KEY = "ssp_active_local_user";
const AUTH_GATE_PASSED_KEY = "ssp_auth_gate_passed";

function getOrCreateGuestId(): string {
  const existing = localStorage.getItem(GUEST_STORAGE_KEY);
  if (existing && existing.length >= 4) return existing;
  const generated = `guest-${Math.random().toString(36).slice(2, 8)}`;
  localStorage.setItem(GUEST_STORAGE_KEY, generated);
  return generated;
}

interface LocalAccount {
  id: string;
  email: string;
  password: string;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  userId: string;
  userEmail: string | null;
  displayName: string;
  isAuthenticatedOrGuest: boolean;
  isGuest: boolean;
  isConfigured: boolean;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<string | null>;
  signUpWithEmail: (email: string, password: string) => Promise<string | null>;
  signInWithGoogle: () => Promise<string | null>;
  continueAsGuest: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [localUser, setLocalUser] = useState<{ id: string; email: string } | null>(() => {
    try {
      const raw = localStorage.getItem(ACTIVE_LOCAL_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [gatePassed, setGatePassed] = useState<boolean>(() => {
    return sessionStorage.getItem(AUTH_GATE_PASSED_KEY) === "1" || Boolean(localStorage.getItem(ACTIVE_LOCAL_USER_KEY));
  });
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        setGatePassed(true);
      }
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        setGatePassed(true);
      }
      setLoading(false);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const signInWithEmail = async (email: string, password: string): Promise<string | null> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || password.length < 4) {
      return "Enter a valid email and a password of at least 4 characters.";
    }
    if (supabase) {
      const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (!error) setGatePassed(true);
      return error ? error.message : null;
    }
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    const accounts: LocalAccount[] = raw ? JSON.parse(raw) : [];
    const match = accounts.find((a) => a.email === cleanEmail);
    if (!match) {
      return "No account found with that email. Click 'Create an account' below to register.";
    }
    if (match.password !== password) {
      return "Incorrect password.";
    }
    const active = { id: match.id, email: match.email };
    localStorage.setItem(ACTIVE_LOCAL_USER_KEY, JSON.stringify(active));
    sessionStorage.setItem(AUTH_GATE_PASSED_KEY, "1");
    setLocalUser(active);
    setGatePassed(true);
    return null;
  };

  const signUpWithEmail = async (email: string, password: string): Promise<string | null> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || password.length < 4) {
      return "Enter a valid email and a password of at least 4 characters.";
    }
    if (supabase) {
      const { error } = await supabase.auth.signUp({ email: cleanEmail, password });
      if (!error) setGatePassed(true);
      return error ? error.message : null;
    }
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    const accounts: LocalAccount[] = raw ? JSON.parse(raw) : [];
    if (accounts.some((a) => a.email === cleanEmail)) {
      return "An account with this email already exists. Switch to Sign in.";
    }
    const newAcct: LocalAccount = {
      id: `user-${cleanEmail.replace(/[^a-z0-9]/g, "-")}`,
      email: cleanEmail,
      password,
    };
    accounts.push(newAcct);
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(accounts));
    const active = { id: newAcct.id, email: newAcct.email };
    localStorage.setItem(ACTIVE_LOCAL_USER_KEY, JSON.stringify(active));
    sessionStorage.setItem(AUTH_GATE_PASSED_KEY, "1");
    setLocalUser(active);
    setGatePassed(true);
    return null;
  };

  const signInWithGoogle = async (): Promise<string | null> => {
    if (!supabase) {
      return "Google OAuth requires VITE_SUPABASE_URL in frontend/.env — use Email Sign-In or Continue as Guest.";
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    return error ? error.message : null;
  };

  const continueAsGuest = () => {
    localStorage.removeItem(ACTIVE_LOCAL_USER_KEY);
    sessionStorage.setItem(AUTH_GATE_PASSED_KEY, "1");
    setLocalUser(null);
    setGatePassed(true);
  };

  const signOut = async () => {
    if (supabase) await supabase.auth.signOut();
    localStorage.removeItem(ACTIVE_LOCAL_USER_KEY);
    sessionStorage.removeItem(AUTH_GATE_PASSED_KEY);
    setSession(null);
    setUser(null);
    setLocalUser(null);
    setGatePassed(false);
  };

  const activeUserId = user?.id ?? localUser?.id ?? guestId;
  const activeEmail = user?.email ?? localUser?.email ?? null;
  const isGuest = !user && !localUser;
  const displayName = activeEmail ? activeEmail.split("@")[0] : "Guest";

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        userId: activeUserId,
        userEmail: activeEmail,
        displayName,
        isAuthenticatedOrGuest: gatePassed,
        isGuest,
        isConfigured: true,
        loading,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        continueAsGuest,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}