import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CampusDesk",
    short_name: "CampusDesk",
    start_url: "/app",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#155bce",
    icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png" }],
  };
}
