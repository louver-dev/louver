import { expect } from "@effect/vitest";
import { Authentication } from "@louver/auth/authentication";
import { onSqlite } from "@louver/server/test-databases";
import { recordSteps, step } from "@louver/server/test-trace";
import * as Effect from "effect/Effect";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { Tokens, allow, exchange, refreshWith } from "#test/setup/assistant.ts";
import { join, openBrowser } from "#test/setup/installation.ts";
import { SlowInstallation } from "#test/setup/node.ts";
import { outcomeWith } from "#test/setup/user/connected-user.ts";

type Connection = "desktop" | "laptop" | "phone" | "tablet";

const Services = Authentication.layer.pipe(
  Layer.provideMerge(SlowInstallation)
);

const noTokens = {
  access_token: Redacted.make(""),
  token_type: "Bearer",
} as const;

onSqlite(Services, (it) => {
  it.effect("requests at the same time follow the model", () =>
    Effect.gen(function* () {
      const { changePassword, client: browser } = yield* join();
      const { client: assistant } = yield* openBrowser();
      const codes = new Map<Connection, string>();
      const received = new Map<Connection, typeof Tokens.Type>();

      const outcomeNow = Effect.fnUntraced(function* (connection: Connection) {
        const { access_token: token } = received.get(connection) ?? noTokens;
        const outcome = yield* outcomeWith(token);

        return outcome === "Success" ? outcome : "Unauthorized";
      });

      const isConnected = (connection: Connection) =>
        Effect.map(outcomeNow(connection), (outcome) => outcome === "Success");

      const receive = Effect.fnUntraced(function* (
        connection: Connection,
        request: Effect.Effect<
          HttpClientResponse.HttpClientResponse,
          HttpClientError.HttpClientError
        >
      ) {
        const tokens = yield* request.pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Tokens)),
          Effect.option
        );

        if (Option.isSome(tokens)) {
          received.set(connection, tokens.value);
        }

        return yield* outcomeNow(connection);
      });

      const { strictly, together, trace } = yield* recordSteps(
        Effect.all(
          {
            connected: Effect.all(
              {
                desktop: isConnected("desktop"),
                laptop: isConnected("laptop"),
                phone: isConnected("phone"),
                tablet: isConnected("tablet"),
              },
              { concurrency: 1 }
            ),
          },
          { concurrency: 1 }
        )
      );

      const receiveCode = Effect.fnUntraced(function* (connection: Connection) {
        const callback = yield* allow(browser);

        codes.set(connection, callback);

        return "Success";
      });

      const agree = (connection: Connection) =>
        step("agree", [connection], receiveCode(connection));

      const exchangeCode = (connection: Connection) =>
        step(
          "exchange",
          [connection],
          receive(connection, exchange(assistant, codes.get(connection) ?? ""))
        );

      const refresh = (connection: Connection) =>
        step(
          "refresh",
          [connection],
          Effect.suspend(() =>
            receive(
              connection,
              refreshWith(assistant, received.get(connection) ?? noTokens)
            )
          )
        );

      const end = step("end", [], Effect.as(changePassword(), "Success"));

      yield* together(agree("laptop"));

      yield* together(exchangeCode("laptop"));

      yield* together(agree("phone"), agree("tablet"));

      yield* together(exchangeCode("tablet"), refresh("laptop"), end);

      yield* together(agree("desktop"));

      yield* together(exchangeCode("phone"));

      yield* together(refresh("laptop"));

      yield* together(exchangeCode("desktop"), refresh("phone"));

      yield* together(refresh("desktop"));

      yield* together(exchangeCode("desktop"));

      yield* together(refresh("desktop"));

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/connections.spock", {
          ...strictly,
          model: "checked",
          requireActions: ["agree", "end", "exchange", "refresh"],
        })
      );
    })
  );
});
