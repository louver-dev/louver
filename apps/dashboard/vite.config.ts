import tailwindcss from "@tailwindcss/vite";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Record from "effect/Record";
import { defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";

import { noncePlaceholder } from "./src/server/nonce-placeholder.ts";

const latinFont = /public-sans-latin-wght-normal-.+\.woff2$/u;

const preloadFont = {
  name: "louver-preload-font",
  transformIndexHtml: {
    handler: (_html, { bundle = {} }) =>
      Fn.pipe(
        Record.keys({ ...bundle }),
        Arr.filter((name) => latinFont.test(name)),
        Arr.map((name) => ({
          attrs: {
            as: "font",
            crossorigin: true,
            href: `./${name}`,
            rel: "preload",
            type: "font/woff2",
          },
          injectTo: "head-prepend",
          tag: "link",
        }))
      ),
    order: "post",
  },
} satisfies Plugin;

export default defineConfig({
  base: "./",
  build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  html: { cspNonce: noncePlaceholder },
  plugins: [tailwindcss(), preloadFont],
});
