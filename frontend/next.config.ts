import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // le navigateur de test (Docker) accede au serveur de dev par ces noms d hote
  allowedDevOrigins: ["host.docker.internal"],
  devIndicators: false, // le badge de dev recouvre le bouton de deconnexion
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
