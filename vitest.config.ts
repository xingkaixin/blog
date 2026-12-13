import path from "node:path";
import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [solid()],
  resolve: {
    conditions: ["browser", "development"],
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: {
    environment: "node",
    server: { deps: { inline: [/node_modules\/(solid-js|@solidjs)\//] } },
  },
});
