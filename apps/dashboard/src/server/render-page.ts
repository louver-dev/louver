import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Headers from "effect/http/Headers";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as Router from "effect/ui/Router";

import { hasBrokenApp } from "../components/page-state/broken-app.ts";
import { hasFailedPage } from "../components/page-state/state-frame.ts";
import { MissingPage } from "../components/placeholder/missing-page.ts";
import { ThemeSchema, themeCookie } from "../components/theme/theme.ts";
import { AppRoute } from "../routes.ts";
import { preferencesOf } from "../texts/i18n.ts";
import type { LanguageSchema } from "../texts/i18n.ts";
import { App } from "../workspace/app.ts";
import { renderBrokenPage } from "./broken-page.ts";
import { noncePlaceholder } from "./nonce-placeholder.ts";
import { preloadCode } from "./preload-code.ts";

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

const sparePage = (language: typeof LanguageSchema.Type) =>
  renderBrokenPage({
    language,
    problem: "unknown",
    theme: "system",
    timeZone: "UTC",
  }).pipe(Effect.map(({ html }) => html));

const scripts = /<script\b[\s\S]*?<\/script>/gu;

/**
 * Prepares the pages that go into `template`. Every page carries a spare page along in each
 * language, which the browser shows if the browser app does not start or stops. Both functions use the language and the theme of the visitor.
 *
 * `render` renders a page with its data. Data that is late loads in the browser. The status says if
 * the visitor gets the "not found" page, if the data of the page failed, so that the page says so
 * and can try again, or if an error left nothing to show. `renderBroken` renders the page for that
 * last error, without scripts.
 */
export const pagesOf = Effect.fnUntraced(function* (template: string) {
  const sparePages = yield* Effect.all(
    { de: sparePage("de"), en: sparePage("en") },
    { concurrency: 1 }
  );

  const fullTemplate = Fn.pipe(
    template,
    Str.replace("<!--broken-de-->", sparePages.de),
    Str.replace("<!--broken-en-->", sparePages.en)
  );

  const bareTemplate = preloadCode(Str.replace(template, scripts, ""), {});

  const render = Effect.fnUntraced(function* (options: {
    readonly nonce: string;
    readonly request: HttpServerRequest.HttpServerRequest;
    readonly route: typeof AppRoute.Type;
  }) {
    const { nonce, request, route } = options;
    const visitor = visitorOf(request);

    const router = yield* Layer.build(
      Router.static({ routes: AppRoute, url: request.url })
    );

    const isMissing = yield* Ref.make(false);

    const rendered = yield* HtmlServer.renderToHtml(
      App,
      { route, visitor },
      { budget: "500 millis", includeProps: true, nonce }
    ).pipe(
      Effect.provideContext(router),
      Effect.provideService(MissingPage, Ref.set(isMissing, true))
    );

    yield* Effect.forEach(
      rendered.failures,
      ({ cause, path }) =>
        Effect.logError("A part of a page did not render", cause).pipe(
          Effect.annotateLogs({ part: path })
        ),
      { concurrency: 1, discard: true }
    );

    const isBroken =
      rendered.model === undefined || hasBrokenApp(rendered.html);

    const loaded = (yield* Ref.get(isMissing)) ? "NotFound" : "Ok";

    const statusOfPage = hasFailedPage(rendered.html)
      ? "ServiceUnavailable"
      : loaded;

    return {
      html: HtmlServer.document(
        preloadCode(fullTemplate, rendered.state),
        rendered,
        { noncePlaceholder }
      ),
      status: isBroken ? "InternalServerError" : statusOfPage,
    } as const;
  });

  const renderBroken = (request: HttpServerRequest.HttpServerRequest) =>
    renderBrokenPage({ ...visitorOf(request), problem: "server" }).pipe(
      Effect.map((rendered) => HtmlServer.document(bareTemplate, rendered))
    );

  return { render, renderBroken };
});
