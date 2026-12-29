import type { NextConfig } from "next";

// La página solo puede hablar con ella misma y con su base de datos.
const datos = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `connect-src 'self' ${datos}`.trim(),
  "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'", "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Procesa los estilos de Tailwind.
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: CSP },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      // Vercel responde "*" en las páginas estáticas: se limita al dominio propio.
      ...(dominio ? [{ key: "Access-Control-Allow-Origin", value: `https://${dominio}` }] : []),
    ],
  }],
};
export default nextConfig;
