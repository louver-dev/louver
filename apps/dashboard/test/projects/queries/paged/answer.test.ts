import { expect, layer } from "@effect/vitest";
import { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { RowCountSchema } from "@louver/contracts/list/answer";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerRequests } from "#test/setup/louver/server-mood.ts";
import { describeNewCheckout } from "#test/setup/new-checkout.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const flags = Arr.makeBy(12, (index) => flagOf(index + 1));
const flag = HtmlLocator.role("link", { name: "Flag 12" });

const decodeQuestion = Schema.decodeOption(
  Schema.fromJsonString(
    Schema.Struct({
      payload: Schema.Struct({
        ...FlagQuestionSchema.fields,
        known: Schema.optionalKey(Schema.String),
        rows: RowCountSchema,
      }),
      tag: Schema.Literal("flags.page"),
    })
  )
);

layer(browserAt("/projects/kiosk/flags?query=12", { flags, isSignedIn: true }))(
  "a list that loads again after a change of something else",
  (it) => {
    it.effect("says what it has, so the server sends no rows", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(flag).toExist();

        yield* describeNewCheckout("The checkout of 2027");

        yield* app.expect(flag).toExist();

        const sent = yield* Effect.flatMap(ServerRequests, Ref.get);

        const questions = Arr.getSomes(
          Arr.map(sent, (text) => decodeQuestion(text))
        );

        const answers = yield* Effect.forEach(
          questions,
          ({ payload }) =>
            asSomebodyElse((client) => client["flags.page"](payload)),
          { concurrency: 1 }
        );

        expect(Arr.map(answers, ({ _tag }) => _tag)).toStrictEqual([
          "Page",
          "Same",
        ]);
      })
    );
  }
);
