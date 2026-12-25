import { dashboardClient } from "@louver/dashboard/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  build: {
    rolldownOptions: { external: /^(?:cloudflare|node):/u },
    ssr: "src/index.ts",
  },
  plugins: [dashboardClient()],
  ssr: {
    noExternal: true,
    resolve: { conditions: ["workerd", "worker", "module", "production"] },
    target: "webworker",
  },
});
