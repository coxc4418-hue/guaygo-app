import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "node:path";

// `--mode native` builds the bundle that goes inside the Android/iOS apps:
// no service worker there (Capacitor serves files locally).
export default defineConfig(({ mode }) => ({
  root: "client",
  envDir: "..",
  plugins: [
    react(),
    tailwindcss(),
    mode !== "native" &&
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["favicon.png", "icon-192.png", "icon-512.png"],
        manifest: {
          name: "GuayGo",
          short_name: "GuayGo",
          description: "Conecta. Une. Vive experiencias.",
          lang: "es",
          theme_color: "#1d4ed8",
          background_color: "#f5f7ff",
          display: "standalone",
          orientation: "portrait",
          start_url: "/",
          icons: [
            { src: "icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,png,svg,woff2}"],
          navigateFallbackDenylist: [/^\/__/],
          runtimeCaching: [
            { urlPattern: /\/music\//, handler: "CacheFirst", options: { cacheName: "music", expiration: { maxEntries: 20 } } },
          ],
        },
      }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client/src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
  server: { port: 5173 },
}));
