import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "vite-plus";
import { onTestFinished } from "vite-plus/test";

/** Starts an app in the runtime of Cloudflare Workers. `entry` is a file that exports `worker`. Returns a function that sends a request, as `POST` if it has a body. */
export const startWorker = async (entry: Readonly<URL>) => {
  const built = await build({
    build: {
      rolldownOptions: { external: /^node:/u },
      ssr: entry.pathname,
      write: false,
    },
    configFile: false,
    logLevel: "silent",
    ssr: { noExternal: true, target: "webworker" },
  });

  const contents = [built]
    .flat()
    .flatMap((result) => ("output" in result ? result.output : []))
    .map((file) => (file.type === "chunk" ? file.code : ""))
    .join("");

  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      compatibilityDate: "2026-12-01",
      compatibilityFlags: ["nodejs_compat"],
      modules: [
        {
          contents: 'export { worker as default } from "./worker.js";',
          path: "index.js",
          type: "ESModule",
        },
        { contents, path: "worker.js", type: "ESModule" },
      ],
    })
  );

  onTestFinished(async () => {
    await miniflare.dispose();
  });

  return async (path: string, body?: string) =>
    await miniflare.dispatchFetch(
      `https://shop.example.com/${path}`,
      body === undefined ? {} : { body, method: "POST" }
    );
};
