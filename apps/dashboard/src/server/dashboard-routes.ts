import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as Fn from "effect/Function";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Str from "effect/String";

import type { dashboardRoutes as Contract } from "../../types/routes.d.ts";
import { LouverClient } from "../api/services/louver-client.ts";
import { AppRoute, preferencesAddress } from "../routes.ts";
import { assetResponse } from "./asset-response.ts";
import { takeBasePath } from "./base-path.ts";
import { clientFiles } from "./client-files.ts";
import { ownClient } from "./own-client.ts";
import { redirectOf } from "./redirect.ts";
import { renderPage } from "./render-page.ts";
import { savePreference } from "./save-preference.ts";
import { securityHeaders } from "./security-headers.ts";

const nonceLength = 16;

const notFound = HttpServerResponse.empty({
  status: HttpStatus.fromLiteral("NotFound"),
});

const redirectTo = (
  route: typeof AppRoute.Type,
  status: "Found" | "MovedPermanently"
) =>
  HttpServerResponse.empty({
    headers: {
      "cache-control": "private, no-store",
      location: AppRoute.print(route),
    },
    status: HttpStatus.fromLiteral(status),
  });

const answerPage = Effect.fnUntraced(function* (template: string) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const { randomBytes } = yield* SecureRandom.SecureRandom;

  const { invalid, redirected, route } = Option.getOrThrow(
    AppRoute.resolve(request.url)
  );

  if (redirected) {
    return redirectTo(route, "MovedPermanently");
  }

  if (invalid.length > 0) {
    return redirectTo(route, "Found");
  }

  const redirect = yield* redirectOf(route, request.url);

  if (Option.isSome(redirect)) {
    return redirectTo(redirect.value, "Found");
  }

  const nonce = yield* randomBytes(nonceLength).pipe(Effect.map(Base64.encode));

  const { html, isMissing } = yield* renderPage({
    nonce,
    request,
    route,
    template,
  });

  const headers = yield* securityHeaders(html, nonce);

  return HttpServerResponse.text(html, {
    contentType: "text/html; charset=utf-8",
    headers: {
      "cache-control": "private, no-store",
      ...headers,
    },
    status: HttpStatus.fromLiteral(isMissing ? "NotFound" : "Ok"),
  });
});

/** Serves the pages and the files of the dashboard at `basePath`. */
export const dashboardRoutes = (({ basePath }) =>
  HttpRouter.use(
    Effect.fnUntraced(function* (router) {
      const platform = yield* Effect.context<
        Digest.Digest | SecureRandom.SecureRandom
      >();

      yield* Effect.orDie(takeBasePath(basePath));

      const template = Fn.pipe(
        clientFiles.template,
        Str.replaceAll('"./assets/', `"${basePath}/assets/`),
        Str.replace(
          'name="base-path" content=""',
          `name="base-path" content="${basePath}"`
        )
      );

      yield* router.add(
        "GET",
        `${basePath}/assets/:name`,
        Effect.map(HttpRouter.params, ({ name = "" }) =>
          Record.get(clientFiles.assets, name).pipe(
            Option.match({
              onNone: () => notFound,
              onSome: (file) => assetResponse(file, name),
            })
          )
        )
      );

      yield* router.add("POST", preferencesAddress, savePreference);

      yield* router.add("GET", `${basePath}/*`, (request) =>
        LouverClient.layer.pipe(
          Layer.provideMerge(ownClient(router, request)),
          Layer.build,
          Effect.flatMap((clients) =>
            Effect.provideContext(answerPage(template), clients)
          ),
          Effect.provideContext(platform)
        )
      );
    })
  ).pipe(
    Layer.provide([Digest.layerWebCrypto, SecureRandom.layerWebCrypto])
  )) satisfies typeof Contract;
