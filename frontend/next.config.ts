import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // le navigateur de test (Docker) accede au serveur de dev par ces noms d hote
  allowedDevOrigins: ["host.docker.internal"],
  devIndicators: false, // le badge de dev recouvre le bouton de deconnexion
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // Directives sans risque pour Next/WebGPU : pas de clickjacking, pas de plugins, pas de base/form externes
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
    ];
  },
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
