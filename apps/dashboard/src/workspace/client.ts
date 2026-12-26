import "../styles.css";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as MutableRef from "effect/MutableRef";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as BrowserRouter from "effect/ui/html/BrowserRouter";
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate";
import * as MessageLog from "effect/ui/MessageLog";

import {
  BrokenApp,
  brokenFallback,
} from "../components/page-state/broken-app.ts";
import { RenewApp } from "../components/page-state/guarded-page.ts";
import { renewApp } from "../components/page-state/renew-app.ts";
import { AppRoute } from "../routes.ts";
import { RightAddress } from "../session/right-address.ts";
import { App } from "./app.ts";

const StateSchema = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Unknown)
);

const elementOf = (selector: string) =>
  Effect.fromOption(Option.fromNullishOr(document.querySelector(selector)));

const reportBroken = Effect.sync(() => {
  globalThis.dispatchEvent(new Event("louver:broken"));
});

const isStarting = MutableRef.make(true);

const reportReady = Effect.sync(() => {
  MutableRef.set(isStarting, false);

  globalThis.dispatchEvent(new Event("louver:ready"));
});

const pressEvents: ReadonlySet<string> = new Set([
  "click",
  "mousedown",
  "pointerdown",
]);

const TakenPress = Layer.succeed(MessageLog.MessageLog, {
  get enabled() {
    return MutableRef.get(isStarting);
  },
  record: (entry) => {
    if (
      Predicate.isTagged(entry, "Update") &&
      Predicate.isTagged(entry.source, "DomEvent") &&
      pressEvents.has(entry.source.name)
    ) {
      globalThis.dispatchEvent(new Event("louver:taken"));
    }
  },
});

const rightAddress = (appOrigin: string) =>
  Effect.sync(() => {
    const { href, origin } = location;

    return appOrigin === "" || appOrigin === origin
      ? Option.none()
      : Option.some(Str.replace(origin, appOrigin)(href));
  });

const Dashboard = Effect.gen(function* () {
  const container = yield* elementOf("#app");
  const { textContent } = yield* elementOf("#state");
  const state = yield* Schema.decodeEffect(StateSchema)(textContent);
  const appOrigin = yield* elementOf('meta[name="app-origin"]');
  const basePath = yield* elementOf('meta[name="base-path"]');

  return HtmlHydrate.hydrateEffect(
    App,
    HtmlHydrate.decodeProps(App, state),
    container,
    state,
    { fallback: (failure, html) => brokenFallback(html)(failure) }
  ).pipe(
    Effect.flatMap(({ adopted }) =>
      adopted.pipe(Effect.andThen(reportReady), Effect.forkScoped)
    ),
    Layer.effectDiscard,
    Layer.provide([
      BrowserRouter.layer({
        base: `${basePath.getAttribute("content")}/`,
        focus: false,
        routes: AppRoute,
      }),
      FetchHttpClient.layer,
      TakenPress,
      Layer.succeed(
        RightAddress,
        rightAddress(appOrigin.getAttribute("content") ?? "")
      ),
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
