"use client";

import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useState } from "react";
import Brand, { Mark } from "@/components/Brand";
import { authEnabled, supabase } from "@/lib/supabase";

const REPO = "https://github.com/AOUIDAWajih/docmind";

function friendlyError(message: string, mode: "in" | "up"): string {
  const m = message.toLowerCase();
  if (m.includes("not confirmed")) return "Confirme d'abord ton adresse : clique sur le lien reçu par e-mail.";
  if (m.includes("already registered") || m.includes("already exists"))
    return "Un compte existe déjà avec cet e-mail. Connecte-toi.";
  if (m.includes("rate limit") || m.includes("too many")) return "Trop de tentatives. Réessaie dans quelques minutes.";
  if (m.includes("password")) return "Mot de passe trop faible : 8 caractères minimum.";
  if (m.includes("email")) return "Cette adresse e-mail n'est pas valide.";
  return mode === "in" ? "E-mail ou mot de passe incorrect." : "L'inscription a échoué. Réessaie.";
}

/** Une vraie question, une vraie reponse, et la page d'ou elle vient. */
function Specimen() {
  return (
    <figure aria-label="Exemple de réponse de DocMind" className="rounded-lg border border-rule bg-paper p-6 md:p-7">
      <p className="text-[15px] font-semibold">Quand Zorbex a-t-elle été fondée&nbsp;?</p>
      <p className="mt-2 font-serif text-[17px] leading-[1.7]">
        En 2019, à Lyon, par Marie{" "}
        <span className="whitespace-nowrap">
          Dupont<span className="cite !cursor-default">1</span>.
        </span>
      </p>

      <div className="mt-4 rounded-md border border-rule bg-desk/50 px-4 py-3.5">
        <p className="flex items-center gap-1.5 text-[12px] text-ink-soft">
          <span className="cite !cursor-default !m-0">1</span>
          <span className="font-semibold text-ink">rapport-annuel-2024.pdf</span>, page 3
        </p>
        <p className="mt-2 font-serif text-[15px] leading-[1.75] text-ink-soft">
          Zorbex conçoit des capteurs pour l&apos;industrie agroalimentaire.{" "}
          <mark className="marker marker-sweep" style={{ "--sweep-delay": "700ms" } as CSSProperties}>
            La société a été fondée en 2019 à Lyon par Marie Dupont.
          </mark>{" "}
          Elle compte aujourd&apos;hui 85 salariés.
        </p>
      </div>

      <p className="mt-7 text-[15px] font-semibold">Et son chiffre d&apos;affaires&nbsp;?</p>
      <div className="mt-2 border-l-2 border-rule pl-4">
        <p className="font-serif text-[17px] leading-[1.7]">Tes documents ne contiennent pas cette information.</p>
      </div>
    </figure>
  );
}

function LoginForm() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  function switchTo(m: "in" | "up") {
    setMode(m);
    setError("");
    setInfo("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    const auth = supabase().auth;
    if (mode === "in") {
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) setError(friendlyError(error.message, "in"));
    } else {
      const { data, error } = await auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) setError(friendlyError(error.message, "up"));
      else if (!data.session) {
        setInfo(`Compte créé. Ouvre le lien envoyé à ${email} pour le confirmer, puis connecte-toi ici.`);
        setMode("in");
        setPassword("");
      }
    }
    setBusy(false);
  }

  const tab = (m: "in" | "up", label: string) => (
    <button
      type="button"
      onClick={() => switchTo(m)}
      aria-pressed={mode === m}
      className={`pb-2 text-[14px] font-semibold ${
        mode === m ? "border-b-[3px] border-marker-deep text-ink" : "border-b-[3px] border-transparent text-ink-soft hover:text-ink"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-dvh bg-desk">
      <header className="mx-auto flex max-w-[76rem] items-center justify-between px-6 py-6 md:px-10">
        <Brand />
        <nav className="flex items-center gap-5 text-[14px] font-semibold">
          <a href="#connexion" className="rounded-sm text-ink hover:underline lg:hidden">
            Se connecter
          </a>
          <Link href="/prive" className="rounded-sm text-sealed hover:underline max-[379px]:hidden">
            Mode Privé
          </Link>
        </nav>
      </header>

      <main className="mx-auto grid max-w-[76rem] gap-12 px-6 pb-16 pt-6 md:px-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-20 lg:pt-12">
        <section>
          <h1 className="max-w-[15ch] font-serif text-[40px] font-semibold leading-[1.06] tracking-[-0.02em] md:text-[56px]">
            Des réponses tirées de tes documents, et de rien d&apos;autre.
          </h1>
          <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-ink-soft">
            Dépose tes PDF, contrats ou notes de cours, puis pose tes questions. Chaque réponse cite la page
            d&apos;où elle vient, et DocMind te dit quand la réponse n&apos;y est pas.
          </p>
          <div className="mt-10 max-w-[34rem]">
            <Specimen />
          </div>
        </section>

        <section id="connexion" className="scroll-mt-6 lg:pt-4">
          <form onSubmit={submit} className="rounded-lg border border-rule bg-paper p-7 md:p-8">
            <div className="flex gap-6 border-b border-rule" role="group" aria-label="Connexion ou inscription">
              {tab("in", "Se connecter")}
              {tab("up", "Créer un compte")}
            </div>

            <label htmlFor="email" className="mt-6 block text-[13px] font-semibold">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-md border border-rule bg-paper px-3 text-[15px] outline-none focus:border-ink"
            />

            <label htmlFor="password" className="mt-4 block text-[13px] font-semibold">
              Mot de passe
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby={mode === "up" ? "password-hint" : undefined}
              className="mt-1.5 h-11 w-full rounded-md border border-rule bg-paper px-3 text-[15px] outline-none focus:border-ink"
            />
            {mode === "up" && (
              <p id="password-hint" className="mt-1.5 text-[12px] text-ink-soft">
                8 caractères minimum.
              </p>
            )}

            {error && (
              <p role="alert" className="mt-4 text-[14px] leading-snug text-danger">
                {error}
              </p>
            )}
            {info && (
              <p role="status" className="mt-4 rounded-md bg-sealed-tint px-3 py-2.5 text-[14px] leading-snug text-sealed">
                {info}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-6 h-11 w-full rounded-md bg-ink text-[15px] font-semibold text-paper hover:bg-ink/90 disabled:opacity-50"
            >
              {busy ? "Un instant…" : mode === "in" ? "Se connecter" : "Créer mon compte"}
            </button>
          </form>

          <div className="mt-5 rounded-lg border border-sealed/25 bg-sealed-tint/60 p-6">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-sealed">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
                <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
              Sans compte, sans serveur
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-ink">
              Le mode Privé lit tes documents et répond directement dans ton navigateur. Rien n&apos;est envoyé
              ailleurs, pas même tes questions.
            </p>
            <Link
              href="/prive"
              className="mt-4 inline-flex h-10 items-center rounded-md border border-sealed/40 bg-paper px-4 text-[14px] font-semibold text-sealed hover:border-sealed"
            >
              Ouvrir le mode Privé
            </Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-[76rem] px-6 pb-10 text-[13px] text-ink-soft md:px-10">
        Projet open source.{" "}
        <a href={REPO} className="rounded-sm font-semibold text-ink underline decoration-rule underline-offset-4 hover:decoration-ink">
          Voir le code sur GitHub
        </a>
      </footer>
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
  if (session === undefined)
    return (
      <div className="flex min-h-dvh items-center justify-center bg-desk" role="status" aria-label="Chargement">
        <Mark className="animate-pulse motion-reduce:animate-none" />
      </div>
    );
  if (!session) return <LoginForm />;
  return <>{children}</>;
}
