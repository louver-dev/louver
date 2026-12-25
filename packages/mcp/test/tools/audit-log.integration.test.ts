import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { App, production } from "../setup/app.ts";
import { connect } from "../setup/client.ts";

const project = { project: "shop" };
const flag = { ...project, flag: "new-checkout" };

const decodeEntries = Schema.decodeUnknownEffect(
  Schema.Struct({
    result: Schema.Struct({
      entries: Schema.Array(Schema.Record(Schema.String, Schema.Json)),
    }),
  })
);

const connectWithChanges = Effect.gen(function* () {
  const { call } = yield* connect("viewer");
  const admin = yield* connect("admin");
  const editor = yield* connect("editor");

  yield* admin.call("create_environment", { ...project, key: "staging" });

  yield* editor.call("create_flag", { ...project, key: "new-checkout" });

  yield* editor.call("turn_flag", { ...flag, ...production, on: true });

  yield* admin.call("turn_flag", {
    ...flag,
    environment: "staging",
    on: true,
  });

  yield* editor.call("delete_flag", flag);

  const entries = (filters: Readonly<Record<string, Schema.Json>> = {}) =>
    call("audit_log", { ...project, ...filters }).pipe(
      Effect.flatMap(decodeEntries),
      Effect.map(({ result }) => result.entries)
    );

  return { call, entries };
});

it.live("the assistant finds out who changed what in a project", () =>
  Effect.gen(function* () {
    const { entries } = yield* connectWithChanges;
    const log = yield* entries();

    assert.deepStrictEqual(
      Arr.map(Arr.take(log, 5), Struct.omit(["createdAt", "id"])),
      [
        { actorId: "editor", key: "new-checkout", type: "flag.deleted" },
        {
          actorId: "admin",
          environment: "staging",
          key: "new-checkout",
          revision: 1,
          type: "flagConfig.saved",
        },
        {
          actorId: "editor",
          environment: "production",
          key: "new-checkout",
          revision: 1,
          type: "flagConfig.saved",
        },
        { actorId: "editor", key: "new-checkout", type: "flag.created" },
        {
          actorId: "admin",
          environment: "staging",
          key: "staging",
          type: "environment.created",
        },
      ]
    );

    assert.isTrue(Arr.every(log, Record.has("createdAt")));
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("the assistant filters the changes and reads older ones", () =>
  Effect.gen(function* () {
    const { call, entries } = yield* connectWithChanges;
    const byEditor = { actorIds: ["editor"], subjects: ["flag"] };
    const matches = yield* entries(byEditor);

    assert.deepStrictEqual(
      Arr.map(matches, ({ type }) => type),
      ["flag.deleted", "flagConfig.saved", "flag.created"]
    );

    assert.deepStrictEqual(
      yield* entries({ ...byEditor, before: matches[0]?.["id"] ?? "" }),
      Arr.drop(matches, 1)
    );

    assert.deepStrictEqual(
      Arr.map(
        yield* entries({ environments: ["staging"], subjects: ["flag"] }),
        ({ actorId, type }) => [actorId, type]
      ),
      [["admin", "flagConfig.saved"]]
    );

    assert.deepStrictEqual(
      yield* call("audit_log", { ...project, environments: ["missing"] }),
      {
        refused:
          'The project "shop" has no environment with this key. Call list_projects to see its environments.',
      }
    );
  }).pipe(Effect.scoped, Effect.provide(App))
);
