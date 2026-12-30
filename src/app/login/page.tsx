"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  FileSearch,
  GitBranch,
  Loader2,
  Network,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allowSignup = process.env.NEXT_PUBLIC_ALLOW_SIGNUP !== "false";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const supabase = createClient();
      if (mode === "signin") {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
        router.push("/");
        router.refresh();
      } else {
        const { error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        setMessage(
          "Account created! Sign in now — or check your inbox if email confirmation is enabled in Supabase."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle compact />
      </div>

      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left Feature Showcase (desktop/tablet) */}
        <div className="hidden lg:flex flex-col justify-between rounded-3xl bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 p-8 text-white shadow-2xl shadow-emerald-900/20">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20 backdrop-blur border border-white/25">
                <GitBranch className="h-6 w-6" />
              </div>
              <div>
                <div className="text-xl font-bold tracking-tight">StudyNexus</div>
                <div className="text-xs text-emerald-100">Cross-Subject AI Study Graph</div>
              </div>
            </div>

            <div className="space-y-3 pt-4">
              <h2 className="text-3xl font-bold leading-tight tracking-tight">
                Connect every book you study in one sitting.
              </h2>
              <p className="text-sm text-emerald-50/90 leading-relaxed">
                Upload Bengali &amp; English book screenshots or chapter PDFs. StudyNexus automatically links related topics across all 10 exam subjects with exact page references.
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-8">
            {[
              {
                icon: Network,
                title: "Auto Cross-Subject Links",
                desc: "Charyapad → Nepal → Pala Dynasty connected across books",
              },
              {
                icon: FileSearch,
                title: "Exact Source Citations",
                desc: "Tap any fact to inspect the original page & excerpt",
              },
              {
                icon: BookOpen,
                title: "One-Sitting Revision Mode",
                desc: "Active recall toggle + cached AI revision sheets",
              },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="flex items-start gap-3 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-3.5"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">{f.title}</div>
                    <div className="text-xs text-emerald-50/80">{f.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Auth Form Card */}
        <div className="surface-card flex flex-col justify-center rounded-3xl p-6 sm:p-9">
          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20">
              <GitBranch className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                StudyNexus
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cross-subject AI study assistant ($0 free tier)
              </p>
            </div>
          </div>

          <div className="hidden lg:block mb-6">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-3">
              <Sparkles className="h-3 w-3" /> Personal Study Workspace
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {mode === "signin" ? "Welcome back" : "Create your account"}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {mode === "signin"
                ? "Sign in to access your connected books & revision sheets."
                : "Set up your private study library in seconds."}
            </p>
          </div>

          {/* Segmented Tab Switcher */}
          {allowSignup && (
            <div className="grid grid-cols-2 rounded-xl bg-slate-100 dark:bg-slate-800/70 p-1 mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                  setMessage(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                  mode === "signin"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                  setMessage(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                  mode === "signup"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/80 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/80 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15 transition-all"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
            {message && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                {message}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white py-3 text-sm font-semibold shadow-md shadow-emerald-600/20 active:scale-[0.99] transition-all disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === "signin" ? "Sign In" : "Create Personal Account"}
            </button>
          </form>

          <div className="mt-6 flex items-start gap-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800/70 p-3 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Protected with Supabase Row-Level Security so only your account can read or modify your uploaded books, facts, and knowledge graph.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
