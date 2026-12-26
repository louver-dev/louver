import { assert, it } from "@effect/vitest";
import type { AuditRecordSchema } from "@louver/contracts/audit-event";
import { AuditEventSchema } from "@louver/contracts/audit-event";
import { Management } from "@louver/effect/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { App, Mcp, production, serve } from "../setup/app.ts";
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

const decodeEvent = Schema.decodeUnknownEffect(AuditEventSchema);

const withoutKey = (record: typeof AuditRecordSchema.Type) => {
  const { key, ...event }: { readonly _tag: string; readonly key?: string } =
    record.event;

  return decodeEvent(event).pipe(
    Effect.map((old) => ({ ...record, event: old })),
    Effect.orDie
  );
};

const FirstRelease = Management.pipe(
  Effect.map((management) => ({
    ...management,
    auditLog: {
      ...management.auditLog,
      ofProject: Fn.flow(
        management.auditLog.ofProject,
        Effect.flatMap(Effect.forEach(withoutKey, { concurrency: 1 }))
      ),
    },
  })),
  Layer.effect(Management)
);

it.live(
  "the assistant finds out what an entry of the first release is about",
  () =>
    Effect.gen(function* () {
      const { entries } = yield* connectWithChanges;
      const admin = yield* connect("admin");
      const { environments, projects } = yield* Management;

      yield* admin.call("create_flag", { ...project, key: "dark-mode" });

      yield* admin.call("create_segment", { ...project, key: "beta" });

      const [{ id: projectId }] = yield* Effect.filterOrFail(
        projects.list,
        Arr.isReadonlyArrayNonEmpty
      );

      const { id: environmentId } = yield* environments
        .list(projectId)
        .pipe(
          Effect.map(Arr.findFirst(({ key }) => key === "staging")),
          Effect.flatMap(Effect.fromOption)
        );

      yield* environments.delete({ environmentId, projectId });

      const log = yield* entries();
      const flagId = log[3]?.["flagId"] ?? "no id";

      assert.deepStrictEqual(
        Arr.map(log, Struct.omit(["actorId", "createdAt", "id"])),
        [
          { environmentId, type: "environment.deleted" },
          { key: "beta", type: "segment.created" },
          { key: "dark-mode", type: "flag.created" },
          { flagId, type: "flag.deleted" },
          { environmentId, flagId, revision: 1, type: "flagConfig.saved" },
          {
            flagId,
            environment: "production",
            revision: 1,
            type: "flagConfig.saved",
          },
          { flagId, type: "flag.created" },
          { environmentId, type: "environment.created" },
          {
            environment: "production",
            key: "production",
            type: "environment.created",
          },
          { key: "shop", type: "project.created" },
        ]
      );
    }).pipe(
      Effect.scoped,
      Effect.provide(Mcp.pipe(Layer.provide(FirstRelease), serve))
    )
);
