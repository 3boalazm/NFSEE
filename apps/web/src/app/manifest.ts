import type { MetadataRoute } from "next";

// The dashboard can be installed to the home screen (optional PWA). Visitors never need to install anything.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NFSEE",
    short_name: "NFSEE",
    description: "NFC identity & networking dashboard",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f7f7f8",
    theme_color: "#111114",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
