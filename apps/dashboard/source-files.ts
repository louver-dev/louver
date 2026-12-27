import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import type { Connect, Plugin, ViteDevServer } from "vite-plus";

import type { ClientFiles } from "./src/server/client-files.ts";

const page = `${import.meta.dirname}/index.html`;
const placeholder = `${import.meta.dirname}/src/server/client-files.ts`;

const runtime = ManagedRuntime.make(Layer.empty);

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const pageIn = (server: ViteDevServer, html: string) =>
  Effect.promise(() =>
    server.httpServer?.listening === true
      ? server.transformIndexHtml("/", html)
      : Promise.resolve(html)
  ).pipe(
    Effect.flatMap((template) =>
      toJson({
        assets: {},
        template: Str.replaceAll(template, '"./src/', '"/src/'),
      } satisfies ClientFiles)
    ),
    Effect.map((files) => `export const clientFiles = ${files};`)
  );

const reloadPage = ({ environments }: ViteDevServer) =>
  Effect.forEach(
    Arr.filter(
      Record.values(environments),
      ({ config }) => config.consumer === "server"
    ),
    (environment) =>
      Effect.forEach(
        environment.moduleGraph.getModulesByFile(placeholder) ?? [],
        (module) => Effect.promise(() => environment.reloadModule(module)),
        { concurrency: 1 }
      ),
    { concurrency: 1, discard: true }
  );

type ServerResponse = Parameters<Connect.NextHandleFunction>[1];

type Headers = Parameters<ServerResponse["writeHead"]>[1];

const policy = "content-security-policy";

const withReportOnly = (headers: Headers) =>
  headers === undefined || Arr.isArray(headers)
    ? headers
    : Record.mapKeys({ ...headers }, (name) =>
        name === policy ? `${policy}-report-only` : name
      );

const onlyReportPolicy = (response: ServerResponse) => {
  const writeHead = response.writeHead.bind(response);

  response.writeHead = (
    status: number,
    text?: string | Headers,
    headers?: Headers
  ) =>
    writeHead(
      status,
      withReportOnly(Predicate.isString(text) ? headers : (headers ?? text))
    );
};

const isInBrowser = ({ environments }: ViteDevServer, file: string) =>
  Arr.some(
    Arr.fromIterable(
      environments.client.moduleGraph.getModulesByFile(file) ?? []
    ),
    ({ type }) => type !== "asset"
  );

/** Lets a development server show the dashboard from its source files. The page loads again when only code of the server changes, and the browser only reports what the content security policy forbids. */
export const sourceFiles = () => {
  let running = Option.none<ViteDevServer>();

  return {
    apply: "serve",
    configureServer: (server) => {
      running = Option.some(server);

      const renewPage = () => {
        runtime.runFork(reloadPage(server));
      };

      server.httpServer?.once("listening", renewPage);

      server.watcher.on("change", (path) => {
        if (path === page) {
          renewPage();
        }
      });

      server.middlewares.use((_request, response, next) => {
        onlyReportPolicy(response);

        next();
      });
    },
    hotUpdate({ file, modules, server }) {
      if (
        this.environment.config.consumer === "server" &&
        Arr.isArrayNonEmpty(modules) &&
        !isInBrowser(server, file)
      ) {
        server.environments.client.hot.send({ type: "full-reload" });
      }
    },
    load: {
      filter: { id: placeholder },
      handler() {
        return Effect.all(
          [
            Effect.fromOption(running),
            Effect.promise(() => this.fs.readFile(page)),
          ],
          { concurrency: "unbounded" }
        ).pipe(
          Effect.flatMap(([server, html]) =>
            pageIn(server, new TextDecoder().decode(html))
          ),
          runtime.runPromise
        );
      },
    },
    name: "louver-source-files",
    transformIndexHtml: () => [
      { attrs: { href: "/src/styles.css", rel: "stylesheet" }, tag: "link" },
    ],
  } satisfies Plugin;
};
