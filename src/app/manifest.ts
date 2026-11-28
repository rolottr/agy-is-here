import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AGY IS HERE",
    short_name: "AGY",
    description:
      "A lost puppy, a late night in Valencia, and one command. Learn Antigravity by rescuing Valencia's lost dogs.",
    start_url: "/",
    display: "standalone",
    background_color: "#03040c",
    theme_color: "#03040c",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
