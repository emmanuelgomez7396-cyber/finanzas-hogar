import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Finanzas del hogar",
  description: "Gastos, presupuesto y cuentas claras del hogar",
  appleWebApp: { capable: true, title: "Finanzas", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#A9CFE6" }, { media: "(prefers-color-scheme: dark)", color: "#0A1422" }],
};
// Pone el tema antes de pintar, para que la pantalla no parpadee.
const TEMA = `try{var t=localStorage.getItem("tema")}catch(e){}document.documentElement.dataset.theme=t||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: TEMA }} /></head>
      <body><div aria-hidden className="paisaje" />{children}</body>
    </html>
  );
}
