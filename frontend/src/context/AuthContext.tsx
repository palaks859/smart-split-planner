import React, { createContext, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

const GUEST_STORAGE_KEY = "ssp_guest_user_id";
const AUTH_GATE_PASSED_KEY = "ssp_auth_gate_passed";

function getOrCreateGuestId(): string {
  const existing = localStorage.getItem(GUEST_STORAGE_KEY);
  if (existing && existing.length >= 4) return existing;
  const generated = `guest-${Math.random().toString(36).slice(2, 8)}`;
  localStorage.setItem(GUEST_STORAGE_KEY, generated);
  return generated;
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
  const [gatePassed, setGatePassed] = useState<boolean>(() => {
    return sessionStorage.getItem(AUTH_GATE_PASSED_KEY) === "1";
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
    if (!cleanEmail || password.length < 6) {
      return "Enter a valid email and a password of at least 6 characters.";
    }
    if (!supabase) {
      return "Email sign-in requires Supabase configuration — please click Continue as Guest.";
    }
    const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    if (!error) setGatePassed(true);
    return error ? error.message : null;
  };

  const signUpWithEmail = async (email: string, password: string): Promise<string | null> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || password.length < 6) {
      return "Enter a valid email and a password of at least 6 characters.";
    }
    if (!supabase) {
      return "Account creation requires Supabase configuration — please click Continue as Guest.";
    }
    const { error } = await supabase.auth.signUp({ email: cleanEmail, password });
    if (!error) setGatePassed(true);
    return error ? error.message : null;
  };

  const signInWithGoogle = async (): Promise<string | null> => {
    if (!supabase) {
      return "Google OAuth requires VITE_SUPABASE_URL in frontend/.env — please click Continue as Guest.";
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    return error ? error.message : null;
  };

  const continueAsGuest = () => {
    sessionStorage.setItem(AUTH_GATE_PASSED_KEY, "1");
    setGatePassed(true);
  };

  const signOut = async () => {
    if (supabase) await supabase.auth.signOut();
    sessionStorage.removeItem(AUTH_GATE_PASSED_KEY);
    setSession(null);
    setUser(null);
    setGatePassed(false);
  };

  const activeUserId = user?.id ?? guestId;
  const activeEmail = user?.email ?? null;
  const isGuest = !user;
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
        isConfigured: isSupabaseConfigured,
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