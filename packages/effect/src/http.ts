import type { Descriptions } from "@louver/core/description/description";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Str from "effect/String";

import { httpHandlerOf } from "./http/handlers.ts";
import type { FlagLayers } from "./louver/service.ts";

/**
 * Answers browsers with `createClient`, and other services. They need an SDK key from `createSdkKey`.
 *
 * Add it to the routes of your app, for example `HttpRouter.serve(Layer.merge(AppRoutes, LouverHttp.flagRoutes(Flags)))`. The addresses start with `/louver/sdk/`. If the app has several services, such as one for each environment, give each a `prefix`.
 *
 * Each client keeps one connection open and gets changes at once, or after `refreshSeconds` if another process made them. It needs no cookie, and it accepts every origin, unless a CORS middleware of your app allows only some. A request can have up to 64 KiB, with the context and the SDK key. Everybody can send requests to it, so limit them like other public addresses of your app.
 *
 * When a Node.js server stops, it waits up to 20 seconds for open connections. To change this time, set `gracefulShutdownTimeout` in `NodeHttpServer.layer`.
 *
 * @typeParam Self - The service that reads the flags.
 * @typeParam Described - The attributes of each kind, if the app described them.
 * @param service - The service that reads the flags. It needs the `layer` with a `database`. A `Flags.Changes` that you made yourself is not enough.
 * @param options - `prefix` is a path before the addresses, for example `/staging`. The `url` of the clients has it too: `https://example.com/staging`.
 * @returns A layer that adds the routes to the `HttpRouter`.
 * @stability unstable
 */
export const flagRoutes = <Self, Described extends Descriptions | undefined>(
  { Changes }: Pick<FlagLayers<Self, Described>, "Changes">,
  { prefix = "/" }: { readonly prefix?: `/${string}` } = {}
) =>
  HttpRouter.use(
    Effect.fnUntraced(function* (router) {
      const handler = yield* httpHandlerOf(Changes);

      const parts = Arr.filter(Str.split(prefix, "/"), (part) =>
        Str.isNonEmpty(part)
      );

      yield* router.add(
        "*",
        `/${Arr.join([...parts, "louver/sdk/*"], "/")}`,
        handler
      );
    })
  );
