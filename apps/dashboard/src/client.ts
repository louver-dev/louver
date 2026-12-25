import "./styles.css";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as BrowserRouter from "effect/ui/html/BrowserRouter";
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate";

import { App } from "./app.ts";
import { AppRoute } from "./routes.ts";

const StateSchema = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Unknown)
);

const elementOf = (selector: string) =>
  Effect.fromOption(Option.fromNullishOr(document.querySelector(selector)));

const Dashboard = Effect.gen(function* () {
  const container = yield* elementOf("#app");
  const { textContent } = yield* elementOf("#state");
  const state = yield* Schema.decodeEffect(StateSchema)(textContent);
  const basePath = yield* elementOf('meta[name="base-path"]');

  return HtmlHydrate.hydrate(
    App,
    HtmlHydrate.decodeProps(App, state),
    container,
    state
  ).pipe(
    Layer.provide([
      BrowserRouter.layer({
        base: `${basePath.getAttribute("content")}/`,
        routes: AppRoute,
      }),
      FetchHttpClient.layer,
    ])
  );
}).pipe(Layer.unwrap);

const reportReady = Effect.sync(() =>
  globalThis.dispatchEvent(new Event("louver:ready"))
);

ManagedRuntime.make(Dashboard).runFork(reportReady);
