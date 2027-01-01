import { assert, describe, it } from "@effect/vitest";
import type { ServedUpdate } from "@louver/core/evaluation";
import { readUpdate } from "@louver/core/ruleset/read-update";
import { applyUpdate } from "@louver/core/ruleset/update";
import { nothingSaved, rulesetOf } from "@louver/core/saved";
import * as Flag from "@louver/effect/Flag";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { createMemory, startServer } from "#test/setup/app.ts";
import { Call, runCall } from "#test/setup/calls.ts";
import {
  askForFlags,
  askForRules,
  createKeys,
  eventsOf,
  user,
} from "#test/setup/sdk.ts";

const oneAfterTheOther = { concurrency: 1 } as const;
const shared = ["checkout", "theme"] as const;

const Steps = Schema.Array(
  Schema.Struct({
    call: Call,
    isRead: Schema.Boolean,
    isShown: Schema.Boolean,
    shown: Schema.Literals(shared),
  })
).check(Schema.isMaxLength(8));

const Served = Schema.fromJsonString(
  Schema.Struct({
    flags: Schema.Record(Schema.String, Schema.Json),
    removed: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  })
);

const follow = <State, E>(
  { next }: Pick<ReturnType<typeof eventsOf>, "next">,
  first: State,
  apply: (state: State, data: string) => Effect.Effect<State, E>
) => {
  let state = first;

  const readUntil = (flag: string): Effect.Effect<State, E> =>
    Effect.gen(function* () {
      const event = yield* next;

      state = yield* apply(state, Str.replace(event, /^data: /u, ""));

      return Str.includes(`"${flag}"`)(event) ? state : yield* readUntil(flag);
    });

  return readUntil;
};

const applyValues = (
  before: ServedUpdate["flags"],
  { flags, removed = Record.keys(before) }: ServedUpdate
) => ({
  ...Record.filter(before, (_, key) => !removed.includes(key)),
  ...flags,
});

describe("an SDK that applies each update", () => {
  it.effect.prop(
    "has the same flags as the app, however late it reads",
    { steps: Steps },
    ({ steps }) =>
      Effect.gen(function* () {
        const { database } = createMemory();
        const { as, forClient, handler } = yield* startServer(database);
        const people = as({ id: "17", role: "admin" });
        const { client, server } = yield* createKeys(people);

        const [page, service] = yield* Effect.all(
          [handler(askForFlags(client)), handler(askForRules(server))],
          oneAfterTheOther
        );

        const readPage = follow(eventsOf(page), {}, (before, data) =>
          Schema.decodeEffect(Served)(data).pipe(
            Effect.map((update) => applyValues(before, update))
          )
        );

        const readService = follow(
          eventsOf(service),
          rulesetOf(nothingSaved),
          (before, data) =>
            Effect.sync(() => applyUpdate(before, readUpdate(data)))
        );

        const show = (key: string, clientSide = true) =>
          people.changeFlag(Flag.boolean(key), (flag) => ({
            ...flag,
            clientSide,
          }));

        const readAll = Effect.fnUntraced(function* (marker: string) {
          yield* show(marker);

          return {
            flags: yield* readPage(marker),
            rules: yield* readService(marker),
          };
        });

        yield* Effect.forEach(
          steps,
          Effect.fnUntraced(function* (
            { call, isRead, isShown, shown },
            index
          ) {
            yield* runCall<Effect.Effect<unknown, { readonly _tag: string }>>(
              people,
              call
            ).pipe(Effect.ignore);

            yield* show(shown, isShown);

            if (isRead) {
              yield* readAll(`marker-${index}`);
            }
          }),
          oneAfterTheOther
        );

        const received = yield* readAll("last");
        const { flags } = yield* forClient({ user });
        const saved = yield* database.load;

        assert.deepStrictEqual(received, {
          flags,
          rules: rulesetOf(saved ?? nothingSaved),
        });
      }),
    { arbitrary: { runs: 200 } }
  );
});
