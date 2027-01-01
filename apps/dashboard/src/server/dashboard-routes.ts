import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Base64 from "effect/encoding/Base64";
import * as Fn from "effect/Function";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { AppRoute, preferencesAddress } from "#dashboard/routes.ts";
import type { dashboardRoutes as Contract } from "#types/routes.d.ts";

import { assetResponse } from "./asset-response.ts";
import { takeBasePath } from "./base-path.ts";
import { clientFiles } from "./client-files.ts";
import { ownClient } from "./own-client.ts";
import { preferencesAt } from "./preferences.ts";
import { redirectOf, withoutKeys } from "./redirect.ts";
import { FailedRequest, pagesOf } from "./render-page.ts";
import { securityHeaders } from "./security-headers.ts";

interface Pages extends Effect.Success<ReturnType<typeof pagesOf>> {
  readonly headersOf: Effect.Success<typeof securityHeaders>;
}

const nonceLength = 16;

const redirectTo = (address: string, status: "Found" | "MovedPermanently") =>
  HttpServerResponse.empty({
    headers: {
      "cache-control": "private, no-store",
      location: address,
    },
    status: HttpStatus.fromLiteral(status),
  });

const pageResponse = (
  { headersOf }: Pages,
  page: {
    readonly html: string;
    readonly nonce?: string;
    readonly status: HttpStatus.Literal;
  }
) =>
  HttpServerResponse.text(page.html, {
    contentType: "text/html; charset=utf-8",
    headers: {
      "cache-control": "private, no-store",
      ...headersOf(page.nonce),
    },
    status: HttpStatus.fromLiteral(page.status),
  });

const answerBroken = Effect.fnUntraced(function* (pages: Pages) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const html = yield* pages.renderBroken(request);

  return pageResponse(pages, { html, status: "InternalServerError" });
});

const answerPage = Effect.fnUntraced(function* (pages: Pages) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const { randomBytes } = yield* SecureRandom.SecureRandom;

  const { invalid, redirected, route } = Option.getOrThrow(
    AppRoute.resolve(request.url)
  );

  if (invalid.length > 0) {
    return redirectTo(withoutKeys(route, request.url, invalid), "Found");
  }

  if (redirected) {
    return redirectTo(AppRoute.print(route), "MovedPermanently");
  }

  const redirect = yield* redirectOf(route, request.url);

  if (Option.isSome(redirect)) {
    return redirectTo(redirect.value, "Found");
  }

  const nonce = yield* randomBytes(nonceLength).pipe(Effect.map(Base64.encode));
  const page = yield* pages.render({ nonce, request, route });

  return page.status === "InternalServerError"
    ? yield* answerBroken(pages)
    : pageResponse(pages, { ...page, nonce });
});

const nameOfPage = (url: string) =>
  Option.match(AppRoute.resolve(url), {
    onNone: () => "unknown",
    onSome: ({ route }) => route._tag,
  });

/** Serves the pages and the files of the dashboard at `basePath`. */
export const dashboardRoutes = (({ appUrl, basePath }) =>
  HttpRouter.use(
    Effect.fnUntraced(function* (router) {
      const platform = yield* HttpPlatform.HttpPlatform;
      const random = yield* SecureRandom.SecureRandom;

      yield* Effect.orDie(takeBasePath(basePath));

      const template = Fn.pipe(
        clientFiles.template,
        Str.replaceAll('"./assets/', `"${basePath}/assets/`),
        Str.replace(
          'name="base-path" content=""',
          `name="base-path" content="${basePath}"`
        ),
        Str.replace(
          'name="app-origin" content=""',
          `name="app-origin" content="${appUrl === undefined ? "" : new URL(appUrl).origin}"`
        )
      );

      const preferences = preferencesAt(appUrl);

      const pages = {
        ...(yield* pagesOf(template, preferences.read)),
        headersOf: yield* securityHeaders,
      };

      yield* router.add(
        "GET",
        `${basePath}/assets/:name`,
        HttpRouter.params.pipe(
          Effect.flatMap(({ name = "" }) =>
            assetResponse(clientFiles.assets, name)
          ),
          Effect.provideService(HttpPlatform.HttpPlatform, platform)
        )
      );

      yield* router.add("POST", preferencesAddress, preferences.save);

      yield* router.add("GET", `${basePath}/*`, (request) =>
        LouverClient.layer.pipe(
          Layer.provideMerge([ownClient(router, request), FailedRequest.layer]),
          Layer.build,
          Effect.flatMap((clients) =>
            Effect.provideContext(answerPage(pages), clients)
          ),
          Effect.tapCause((cause) =>
            Effect.logError("The server cannot answer with a page", cause)
          ),
          Effect.annotateLogs({ page: nameOfPage(request.url) }),
          Effect.catchCause(() => answerBroken(pages)),
          Effect.provideService(SecureRandom.SecureRandom, random)
        )
      );
    })
  ).pipe(
    Layer.provide([
      Digest.layerWebCrypto,
      HttpServer.layerServices,
      SecureRandom.layerWebCrypto,
    ])
  )) satisfies typeof Contract;
