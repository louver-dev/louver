import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as Router from "effect/ui/Router";

import { App } from "../app.ts";
import { MissingPage } from "../components/placeholder/missing-page.ts";
import { ThemeSchema, themeCookie } from "../components/theme.ts";
import { preferencesOf } from "../i18n.ts";
import { AppRoute } from "../routes.ts";
import { noncePlaceholder } from "./nonce-placeholder.ts";

const visitorOf = ({
  cookies,
  headers,
}: HttpServerRequest.HttpServerRequest) => ({
  ...preferencesOf({
    acceptLanguage: Headers.get(headers, "accept-language").pipe(
      Option.getOrElse(() => "")
    ),
    cookies,
  }),
  theme: Record.get(cookies, themeCookie).pipe(
    Option.filter(Schema.is(ThemeSchema)),
    Option.getOrElse(() => "system" as const)
  ),
});

/**
 * Renders a page with the data, the language and the theme of the visitor. Data that is late loads
 * in the browser. `isMissing` says that the visitor gets the "not found" page.
 */
export const renderPage = Effect.fnUntraced(function* (options: {
  readonly nonce: string;
  readonly request: HttpServerRequest.HttpServerRequest;
  readonly route: typeof AppRoute.Type;
  readonly template: string;
}) {
  const { nonce, request, route, template } = options;

  const router = yield* Layer.build(
    Router.static({ routes: AppRoute, url: request.url })
  );

  const isMissing = yield* Ref.make(false);

  const rendered = yield* HtmlServer.renderToHtml(
    App,
    { route, visitor: visitorOf(request) },
    { budget: "500 millis", includeProps: true, nonce }
  ).pipe(
    Effect.provideContext(router),
    Effect.provideService(MissingPage, Ref.set(isMissing, true))
  );

  yield* Effect.forEach(
    rendered.failures,
    (failure) => Effect.logError("A part of a page did not render", failure),
    { concurrency: 1, discard: true }
  );

  return {
    html: HtmlServer.document(template, rendered, { noncePlaceholder }),
    isMissing: yield* Ref.get(isMissing),
  };
});
