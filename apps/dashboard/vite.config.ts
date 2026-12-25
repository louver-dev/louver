import tailwindcss from "@tailwindcss/vite";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Record from "effect/Record";
import { defineConfig } from "vite-plus";
import type { IndexHtmlTransformContext, Plugin } from "vite-plus";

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

type Bundle = NonNullable<IndexHtmlTransformContext["bundle"]>;

const isComponent = (name: string) => /^[A-Z][a-z]\w{2,}$/u.test(name);

const codeOf = (bundle: Bundle, file: string): readonly string[] => {
  const output = bundle[file];

  return output?.type === "chunk" && !output.isEntry
    ? [file, ...Arr.flatMap(output.imports, (next) => codeOf(bundle, next))]
    : [];
};

const preloadPages = {
  name: "louver-preload-pages",
  transformIndexHtml: {
    handler: (_html, { bundle = {} }) =>
      Fn.pipe(
        Record.values({ ...bundle }),
        Arr.filter((output) => output.type === "chunk"),
        Arr.filter(({ isDynamicEntry }) => isDynamicEntry),
        Arr.flatMap(({ exports, fileName }) =>
          Arr.cartesian(
            Arr.filter(exports, (name) => isComponent(name)),
            Arr.dedupe(codeOf(bundle, fileName))
          )
        ),
        Arr.groupBy(([, file]) => file),
        Record.toEntries,
        Arr.map(([file, uses]) => ({
          attrs: {
            crossorigin: true,
            "data-code-of": Arr.join(
              Arr.map(uses, ([page]) => page),
              " "
            ),
            href: `./${file}`,
            rel: "modulepreload",
          },
          injectTo: "head",
          tag: "link",
        }))
      ),
    order: "post",
  },
} satisfies Plugin;

export default defineConfig({
  base: "./",
  build: {
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "start", priority: 1, tags: ["$initial"] },
            { minShareCount: 2, name: "shared" },
          ],
        },
      },
    },
  },
  html: { cspNonce: noncePlaceholder },
  plugins: [tailwindcss(), preloadFont, preloadPages],
});
