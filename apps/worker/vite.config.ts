import { defineConfig } from "vite-plus";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  build: {
    rolldownOptions: { external: /^node:/u },
    ssr: "src/index.ts",
  },
  ssr: {
    noExternal: true,
    resolve: { conditions: ["workerd", "worker", "module", "production"] },
    target: "webworker",
  },
});
