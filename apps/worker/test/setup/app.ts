import { description } from "@louver/auth/test-assistant";
import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import { AppRpcs } from "@louver/rpc/app";
import { LiveRpcs } from "@louver/rpc/live";
import * as Effect from "effect/Effect";
import type * as Cookies from "effect/http/Cookies";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import type * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";

const output = `${import.meta.dirname}/../../dist`;
const appUrl = "http://flags.localhost";

export const settings = {
  APP_ENV: "production",
  APP_URL: appUrl,
  AUTH_SECRET: Str.repeat("a", 32),
  CLIENT_IP_HEADER: "x-real-ip",
};

export const owner = {
  email: EmailSchema.make("owner@example.com"),
  name: NameSchema.make("First Owner"),
};

export const password = Redacted.make("correct horse battery");

/** The setup code in a line of the log, if it has one. */
export const setupCodeIn = (line: string) =>
  /(?<=setup code )[\da-f]{32}/u.exec(line)?.[0];

/** Starts the built Worker in workerd. `setupCodes` has the setup codes from its log, and `logs` all other lines. An app with the same `resourcePersistencePath` finds the data of the app before it. A browser needs an `APP_URL` with the `port`. */
export const startApp = Effect.fnUntraced(function* (
  bindings: Readonly<Record<string, string>> & {
    readonly APP_URL?: string;
  } = settings,
  options: Pick<
    Extract<
      Parameters<typeof convertV4MiniflareOptions>[0],
      { readonly modules: readonly unknown[] }
    >,
    "email" | "log" | "port" | "resourcePersistencePath" | "serviceBindings"
  > = {}
) {
  const logs = yield* Queue.unbounded<string>();
  const setupCodes = yield* Queue.unbounded<Redacted.Redacted>();

  const miniflare = yield* Effect.acquireRelease(
    Effect.sync(
      () =>
        new Miniflare(
          convertV4MiniflareOptions({
            bindings,
            compatibilityDate: "2026-11-17",
            durableObjects: {
              LOUVER: { className: "Louver", useSQLite: true },
            },
            handleStructuredLogs: ({ message }) => {
              const setupCode = setupCodeIn(message);

              if (setupCode === undefined) {
                Queue.offerUnsafe(logs, message);
              } else {
                Queue.offerUnsafe(setupCodes, Redacted.make(setupCode));
              }
            },
            outboundService: () => Response.json(description),
            modules: [{ path: `${output}/index.js`, type: "ESModule" }],
            modulesRoot: output,
            ...options,
          })
        )
    ),
    (running) => Effect.ignoreCause(Effect.promise(() => running.dispose()))
  );

  const { href } = yield* Effect.promise(() => miniflare.ready);

  const { APP_URL: origin = appUrl } = bindings;

  return { href, logs, origin, setupCodes };
});

const noCookies = Ref.make<readonly Cookies.Cookie[]>([]);

/** Calls the app like a browser that keeps its cookies. Pass the same `cookies` to open several apps in one browser. */
export const openBrowser = Effect.fnUntraced(function* (
  href: string,
  origin: string = appUrl,
  cookies?: Effect.Success<typeof noCookies>
) {
  const browser = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest(
      HttpClientRequest.setHeaders({ origin, "x-real-ip": "192.0.2.1" })
    ),
    HttpClient.withCookiesRef(cookies ?? (yield* noCookies))
  );

  const client = HttpClient.mapRequestInput(
    browser,
    HttpClientRequest.prependUrl(href)
  );

  const servedAt = (path: string) =>
    RpcClient.layerProtocolHttp({ url: `${href}${path}` }).pipe(
      Layer.provide([
        RpcSerialization.layerNdjson,
        Layer.succeed(HttpClient.HttpClient, browser),
      ])
    );

  const rpc = yield* RpcClient.make(AppRpcs, { flatten: true }).pipe(
    Effect.provide(servedAt("louver/rpc"))
  );

  const live = yield* RpcClient.make(LiveRpcs, { flatten: true }).pipe(
    Effect.provide(servedAt("louver/live"))
  );

  const post = (
    path: string,
    body: Schema.Json,
    headers: Readonly<Record<string, string>> = {}
  ) =>
    HttpClientRequest.post(path, { headers }).pipe(
      HttpClientRequest.bodyJsonUnsafe(body),
      client.execute
    );

  return { client, live, post, rpc };
});

export const signIn = (
  { post }: Pick<Effect.Success<ReturnType<typeof openBrowser>>, "post">,
  { email }: { readonly email: string } = owner
) =>
  post("/louver/auth/sign-in/email", {
    email,
    password: Redacted.value(password),
  });

/** The first user of a new installation, signed in. */
export const setUpOwner = Effect.fnUntraced(function* (
  {
    href,
    origin,
    setupCodes,
  }: Pick<
    Effect.Success<ReturnType<typeof startApp>>,
    "href" | "origin" | "setupCodes"
  >,
  cookies?: Parameters<typeof openBrowser>[2]
) {
  const browser = yield* openBrowser(href, origin, cookies);

  yield* browser.client.get("/health");

  const code = yield* Queue.take(setupCodes);

  yield* browser.rpc("setup.run", { ...owner, code, password });

  yield* signIn(browser);

  return browser;
});
