import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured } from "../lib/supabase";
import { SplitBeamBanner } from "./SplitBeamBanner";

interface LoginModalProps {
  isOpen?: boolean;
  open?: boolean;
  fullPage?: boolean;
  onClose?: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, open, fullPage = false, onClose }) => {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, continueAsGuest } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!fullPage && !(isOpen ?? open)) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    const err =
      mode === "signin"
        ? await signInWithEmail(email, password)
        : await signUpWithEmail(email, password);
    setSubmitting(false);
    if (err) {
      setError(err);
    } else if (mode === "signup" && isSupabaseConfigured) {
      setInfo("Account created! Check your email for confirmation or sign in.");
    } else if (onClose) {
      onClose();
    }
  };

  const handleGoogle = async () => {
    setError(null);
    const err = await signInWithGoogle();
    if (err) setError(err);
  };

  const card = (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="Smart Split logo" className="h-9 w-9 rounded-xl shadow-xs" />
            <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Smart Split-Journey Planner
            </span>
          </div>
          <SplitBeamBanner />
          <h2 className="mt-2 text-2xl font-bold text-slate-900">
            {mode === "signin" ? "Welcome back" : "Create your account"}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Sign in to plan multimodal Indian journeys, compare split fares, and save corridors.
          </p>
        </div>
        {!fullPage && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close"
          >
            ✕
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-800">Email address</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-indigo-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-800">Password</label>
          <input
            type="password"
            required
            minLength={4}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-500 focus:border-indigo-600 focus:outline-none"
          />
        </div>

        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>
        )}
        {info && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{info}</p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
        >
          {submitting
            ? "Please wait..."
            : mode === "signin"
            ? "Sign in"
            : "Create Account & Continue"}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
        <div className="h-px flex-1 bg-slate-200" />
        <span>OR</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      <div className="space-y-2.5">
        {isSupabaseConfigured && (
          <button
            type="button"
            onClick={handleGoogle}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            <span>Continue with Google</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            continueAsGuest();
            if (onClose) onClose();
          }}
          className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
        >
          Continue without account
        </button>
      </div>

      <p className="mt-5 text-center text-xs text-slate-600">
        {mode === "signin" ? "New here? " : "Already have an account? "}
        <button
          type="button"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setError(null);
          }}
          className="font-semibold text-indigo-700 hover:underline"
        >
          {mode === "signin" ? "Create an account" : "Sign in"}
        </button>
      </p>
    </div>
  );

  if (fullPage) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-indigo-50/40 to-slate-100 px-4 py-10">
        {card}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      {card}
    </div>
  );
};