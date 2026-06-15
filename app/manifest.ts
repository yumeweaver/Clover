import type { MetadataRoute } from "next";

/** PWA manifest. Next serves this at /manifest.webmanifest. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Journey — Finance",
    short_name: "Journey",
    description: "Personal monthly finance tracker. Offline-first.",
    start_url: "/",
    display: "standalone",
    background_color: "#0c1f17",
    theme_color: "#16a34a",
    orientation: "portrait",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
