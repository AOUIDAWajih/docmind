import type { Metadata, Viewport } from "next";
import { Literata, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

// Literata : serif dessinee pour la lecture longue (reponses, passages cites)
const read = Literata({
  variable: "--font-read",
  subsets: ["latin"],
  axes: ["opsz"],
});

// Schibsted Grotesk : l'interface (boutons, listes, formulaires)
const ui = Schibsted_Grotesk({
  variable: "--font-ui",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DocMind",
  description:
    "Pose tes questions à tes documents. Chaque réponse cite la page d'où elle vient, et DocMind dit quand la réponse n'y est pas.",
};

export const viewport: Viewport = {
  themeColor: "#edf0f4",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${read.variable} ${ui.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
