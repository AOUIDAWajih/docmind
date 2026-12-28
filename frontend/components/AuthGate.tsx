"use client";

import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { authEnabled, supabase } from "@/lib/supabase";

function LoginForm() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    const auth = supabase().auth;
    if (mode === "in") {
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) setError("Email ou mot de passe incorrect.");
    } else {
      const { data, error } = await auth.signUp({ email, password });
      if (error) setError(error.message);
      else if (!data.session) setInfo("Compte créé. Clique sur le lien reçu par email pour le confirmer, puis connecte-toi.");
    }
    setBusy(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-zinc-200">
        <h1 className="text-xl font-bold tracking-tight">DocMind AI</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {mode === "in" ? "Connecte-toi à ton espace" : "Crée ton compte"}
        </p>
        <label className="mt-6 block text-xs font-medium text-zinc-600">Email</label>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />
        <label className="mt-4 block text-xs font-medium text-zinc-600">Mot de passe</label>
        <input
          type="password"
          required
          minLength={8}
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        {info && <p className="mt-3 text-sm text-emerald-700">{info}</p>}
        <button
          disabled={busy}
          className="mt-6 w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {mode === "in" ? "Se connecter" : "Créer mon compte"}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode(mode === "in" ? "up" : "in");
            setError("");
            setInfo("");
          }}
          className="mt-3 w-full text-center text-xs text-indigo-600 hover:underline"
        >
          {mode === "in" ? "Pas de compte ? Inscris-toi" : "Déjà un compte ? Connecte-toi"}
        </button>
        <Link
          href="/prive"
          className="mt-6 block rounded-lg bg-emerald-50 px-3 py-2 text-center text-xs font-medium text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
        >
          🔒 Essayer le mode Privé, sans compte
        </Link>
      </form>
    </div>
  );
}

export default function AuthGate({ children }: { children: ReactNode }) {
  // undefined = on ne sait pas encore, null = deconnecte
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!authEnabled) return;
    const auth = supabase().auth;
    auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!authEnabled) return <>{children}</>;
  if (session === undefined) return <div className="p-8 text-sm text-zinc-500">Chargement…</div>;
  if (!session) return <LoginForm />;
  return <>{children}</>;
}
