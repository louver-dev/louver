import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import { defineConfig } from "vite-plus";
import type { IndexHtmlTransformContext, Plugin } from "vite-plus";

import { sourceFiles } from "./source-files.ts";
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
  const chunks = Arr.filter(
    Record.values(bundle),
    (output) => output.type === "chunk"
  );

  const importsOf = (id: string) =>
    Arr.flatMap(chunks, ({ fileName, imports }) =>
      fileName === id ? imports : []
    );

  const entries = Fn.pipe(
    Arr.filter(chunks, ({ isEntry }) => isEntry),
    Arr.map(({ fileName }) => fileName)
  );

  return Arr.difference(
    reachableFrom([file], importsOf),
    reachableFrom(entries, importsOf)
  );
};

const signInPages = /\/pages\/(?:set-password|sign-in)\.ts$/u;
const consentPage = /\/pages\/consent\.ts$/u;
const flagListPages = /\/(?:pages\/projects\/flags|workspace\/workspace)\.ts$/u;

const pagesWithoutEditor =
  /\/(?:pages\/.+|flags\/components\/jump-search)\.ts$/u;

const sharedFiles = [
  { name: "shared", pages: [signInPages, flagListPages] },
  { name: "shared-sign-in", pages: [signInPages] },
  { name: "shared-lists", pages: [consentPage, flagListPages] },
  { name: "shared-consent", pages: [consentPage] },
  { name: "shared-workspace", pages: [flagListPages] },
  { name: "shared-areas", pages: [pagesWithoutEditor] },
];

const sharedFileFor = (users: readonly string[]) =>
  Fn.pipe(
    sharedFiles,
    Arr.findFirst(({ pages }) =>
      Arr.every(pages, (page) => Arr.some(users, (id) => page.test(id)))
    ),
    Option.match({
      onNone: () => "shared-editor",
      onSome: ({ name }) => name,
    })
  );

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
    chunkImportMap: true,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "library",
              priority: 2,
              tags: ["$initial"],
              test: /node_modules/u,
            },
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
  optimizeDeps: { include: ["@effect/ui-devtools"] },
  plugins: [
    tailwindcss(),
    preloadFont,
    preloadPages,
    sourceFiles(),
    DevToolsVite.plugin({
      dispatch: true,
      overlay: { position: "TopLeft" },
    }),
  ],
});
