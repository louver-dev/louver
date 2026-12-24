import { defineConfig } from "vite-plus";

export default defineConfig({
  build: {
    rolldownOptions: { external: /^(?:cloudflare|node):/u },
    ssr: "src/index.ts",
  },
  ssr: {
    noExternal: true,
    resolve: { conditions: ["workerd", "worker", "module", "production"] },
    target: "webworker",
  },
});
