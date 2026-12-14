import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwind(), cloudflare()],
  server: {
    strictPort: true,
    host: "localhost",
    fs: {
      deny: [
        ".env*",
        "**/.dev.vars*",
        "**/.private/**",
        "**/.wrangler/**",
        "**/.git/**",
        "**/*.{pem,crt}",
      ],
    },
  },
});
