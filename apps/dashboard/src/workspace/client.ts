import "#dashboard/styles.css";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as BrowserRouter from "effect/ui/html/BrowserRouter";
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate";

import { serverErrorNews } from "#dashboard/api/server-error-news.ts";
import {
  BrokenApp,
  brokenFallback,
} from "#dashboard/components/page-state/broken-app.ts";
import { RenewApp } from "#dashboard/components/page-state/guarded-page.ts";
import { loadLateCode } from "#dashboard/components/page-state/late-component.ts";
import { renewApp } from "#dashboard/components/page-state/renew-app.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { RightAddress } from "#dashboard/session/right-address.ts";

import { App, loadFirstPage } from "./app.ts";
import { keepPagesOutOf } from "./browser-history.ts";
import { thisPage } from "./this-page.ts";

const StateSchema = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Unknown)
);

const elementOf = (selector: string) =>
  Effect.fromOption(Option.fromNullishOr(document.querySelector(selector)));

const metaOf = (name: "app-origin" | "base-path" | "server-error") =>
  Effect.map(
    elementOf(`meta[name="${name}"]`),
    (meta) => meta.getAttribute("content") ?? ""
  );

const report = (name: "louver:broken" | "louver:ready") =>
  Effect.sync(() => {
    thisPage()?.dispatchEvent(new Event(name));
  });

const reportBroken = report("louver:broken");
const reportReady = report("louver:ready");

const rightAddress = (appOrigin: string) =>
  Effect.sync(() => {
    const { href, origin } = location;

    return appOrigin === "" || appOrigin === origin
      ? Option.none()
      : Option.some(Str.replace(origin, appOrigin)(href));
  });

const Dashboard = Effect.gen(function* () {
  yield* keepPagesOutOf(history);

  const container = yield* elementOf("#app");
  const { textContent } = yield* elementOf("#state");
  const state = yield* Schema.decodeEffect(StateSchema)(textContent);
  const appOrigin = yield* metaOf("app-origin");
  const basePath = yield* metaOf("base-path");
  const failedRequest = yield* metaOf("server-error");

  if (import.meta.env.DEV) {
    yield* loadLateCode;
  }

  const props = yield* HtmlHydrate.decodeProps(App, state);

  yield* loadFirstPage(props.route).pipe(Effect.timeoutOption("1 second"));

  if (thisPage() === null) {
    return yield* Effect.never;
  }

  return HtmlHydrate.hydrateEffect(App, props, container, state, {
    fallback: (failure, html) => brokenFallback(html)(failure),
  }).pipe(
    Effect.flatMap(({ adopted }) =>
      adopted.pipe(Effect.andThen(reportReady), Effect.forkScoped)
    ),
    Layer.effectDiscard,
    Layer.provide([
      BrowserRouter.layer({
        base: `${basePath}/`,
        focus: false,
        routes: AppRoute,
      }),
      FetchHttpClient.layer,
      serverErrorNews(Option.liftPredicate(failedRequest, Str.isNonEmpty)),
      Layer.succeed(RightAddress, rightAddress(appOrigin)),
      RenewApp.pipe(
        Effect.map((renew) => Effect.andThen(reportBroken, renew)),
        Layer.effect(BrokenApp),
        Layer.provideMerge(renewApp)
      ),
    ])
  );
}).pipe(
  Layer.unwrap,
  Layer.tapCause(() => reportBroken)
);

ManagedRuntime.make(Dashboard).runFork(Effect.void);
