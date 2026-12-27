import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Finanzas del hogar", short_name: "Finanzas", lang: "es-CO", start_url: "/", display: "standalone",
    background_color: "#A9CFE6", theme_color: "#A9CFE6",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  };
}
