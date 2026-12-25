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

const reachableFrom = (
  found: readonly string[],
  next: (id: string) => readonly string[]
): readonly string[] => {
  const added = Fn.pipe(
    Arr.flatMap(found, (id) => next(id)),
    Arr.dedupe,
    Arr.difference(found)
  );

  return Arr.isReadonlyArrayEmpty(added)
    ? found
    : reachableFrom([...found, ...added], next);
};

const codeOf = (bundle: Bundle, file: string) => {
  const next = (id: string) => {
    const output = bundle[id];

    return output?.type === "chunk" ? output.imports : [];
  };

  return Arr.filter(reachableFrom([file], next), (id) => {
    const output = bundle[id];

    return output?.type === "chunk" && !output.isEntry;
  });
};

const signInPages = /\/pages\/(?:consent|set-password|sign-in)\.ts$/u;
const flagListPages = /\/(?:pages\/projects\/flags|workspace\/workspace)\.ts$/u;

const sharedFileFor = (users: readonly string[]) => {
  const isForFlagList = Arr.some(users, (id) => flagListPages.test(id));

  if (Arr.some(users, (id) => signInPages.test(id))) {
    return isForFlagList ? "shared" : "shared-sign-in";
  }

  return isForFlagList ? "shared-workspace" : "shared-areas";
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
            codeOf(bundle, fileName)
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
            {
              includeDependenciesRecursively: false,
              minShareCount: 2,
              name: (file, context) =>
                sharedFileFor(
                  reachableFrom(
                    [file],
                    (id) => context.getModuleInfo(id)?.importers ?? []
                  )
                ),
            },
          ],
        },
      },
    },
  },
  html: { cspNonce: noncePlaceholder },
  plugins: [tailwindcss(), preloadFont, preloadPages],
});
