import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: "demo-entry",
      transformIndexHtml: {
        order: "pre",
        handler: (html) =>
          html.replace("/apps/web/src/main.tsx", "/apps/demo/main.tsx"),
      },
    },
  ],
  build: { outDir: "dist/demo", emptyOutDir: true },
  preview: { host: "localhost", port: 4173, strictPort: true },
});
