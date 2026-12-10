import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

const GUEST_ID_STORAGE_KEY = "ssp_guest_user_id";

function getOrCreateGuestId(): string {
  const existing = localStorage.getItem(GUEST_ID_STORAGE_KEY);
  if (existing) {
    return existing;
  }
  const generated =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `guest-${crypto.randomUUID()}`
      : `guest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem(GUEST_ID_STORAGE_KEY, generated);
  return generated;
}

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  userId: string;
  displayName: string;
  isGuest: boolean;
  isSupabaseConfigured: boolean;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpWithEmail: (email: string, password: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  continueAsGuest: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [session, setSession] = useState<Session | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(() => !isSupabaseConfigured);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) {
      setIsGuest(true);
      setLoading(false);
      return;
    }

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      if (data.session) {
        setIsGuest(false);
      } else {
        // Default to guest mode so search and saved routes are never blocked
        setIsGuest(true);
      }
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        setIsGuest(false);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      return { error: "Supabase is not configured. Use Continue as Guest." };
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (!error) {
      setIsGuest(false);
    }
    return { error: error?.message ?? null };
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      return { error: "Supabase is not configured. Use Continue as Guest.", needsConfirmation: false };
    }
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (!error && data.session) {
      setIsGuest(false);
    }
    return {
      error: error?.message ?? null,
      needsConfirmation: Boolean(!error && !data.session),
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) {
      return { error: "Supabase is not configured. Use Continue as Guest." };
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin,
      },
    });
    return { error: error?.message ?? null };
  }, []);

  const continueAsGuest = useCallback(() => {
    setIsGuest(true);
  }, []);

  const signOut = useCallback(async () => {
    if (supabase && session) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setIsGuest(true);
  }, [session]);

  const user = session?.user ?? null;
  const userId = user?.id ?? guestId;
  const displayName =
    user?.user_metadata?.full_name ??
    user?.email ??
    (isGuest ? `Guest (${guestId.slice(0, 12)})` : "Guest");

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      userId,
      displayName,
      isGuest: !user,
      isSupabaseConfigured,
      loading,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      continueAsGuest,
      signOut,
    }),
    [
      user,
      session,
      userId,
      displayName,
      loading,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      continueAsGuest,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
