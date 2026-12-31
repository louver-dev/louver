import { assert, it } from "@effect/vitest";
import {
  AuditEventSchema,
  AuditRecordSchema,
} from "@louver/contracts/audit/event";
import { ProjectIdSchema } from "@louver/contracts/id";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Management } from "@louver/effect/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { App, Mcp, production, serve } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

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

    const olderMatches = yield* entries({
      ...byEditor,
      before: matches[0]?.["id"] ?? "",
    });

    assert.deepStrictEqual(olderMatches, Arr.drop(matches, 1));

    const afterLastPage = yield* call("audit_log", {
      ...project,
      ...byEditor,
      before: matches[2]?.["id"] ?? "",
    });

    assert.deepStrictEqual(afterLastPage, { result: { entries: [] } });

    const stagingEntries = yield* entries({
      environments: ["staging"],
      subjects: ["flag"],
    });

    assert.deepStrictEqual(
      Arr.map(stagingEntries, ({ actorId, type }) => [actorId, type]),
      [["admin", "flagConfig.saved"]]
    );

    const withMissingEnvironment = yield* call("audit_log", {
      ...project,
      environments: ["missing"],
    });

    assert.deepStrictEqual(withMissingEnvironment, {
      refused:
        'The project "shop" has no environment with this key. Call list_projects to see its environments.',
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("the assistant finds out who created one flag", () =>
  Effect.gen(function* () {
    const { call, entries } = yield* connectWithChanges;
    const admin = yield* connect("admin");

    yield* admin.call("create_flag", { ...project, key: "dark-mode" });

    yield* admin.call("create_flag", { ...project, key: "search" });

    const log = yield* entries({ flag: "dark-mode" });

    assert.deepStrictEqual(
      Arr.map(log, Struct.pick(["actorId", "key", "type"])),
      [{ actorId: "admin", key: "dark-mode", type: "flag.created" }]
    );

    const ofDeletedFlag = yield* call("audit_log", flag);

    assert.deepStrictEqual(ofDeletedFlag, {
      refused:
        'The project "shop" has no flag with this key. Call list_flags with a word of the key or the name as search to find it.',
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("the assistant learns that an empty log does not prove anything", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    yield* call("create_flag", { ...project, key: "new-checkout" });

    const log = yield* call("audit_log", flag);

    assert.deepStrictEqual(log, {
      result: {
        entries: [],
        note: "No entry fits. This does not mean that nobody changed anything, because an app can run without this log. flag_history and segment_history still show who saved a configuration.",
      },
    });
  }).pipe(Effect.scoped, Effect.provide(serve(Mcp, { audit: false })))
);

const decodeRecords = Schema.decodeUnknownEffect(
  Schema.Array(Schema.toType(AuditRecordSchema))
);

const appWithRecords = (
  change: (record: typeof AuditRecordSchema.Type) => object
) => {
  const Changed = Management.pipe(
    Effect.map((management) => ({
      ...management,
      auditLog: {
        ...management.auditLog,
        ofProject: Fn.flow(
          management.auditLog.ofProject,
          Effect.map((records) => Arr.map(records, (one) => change(one))),
          Effect.flatMap((records) => decodeRecords(records)),
          Effect.orDie
        ),
      },
    })),
    Layer.effect(Management)
  );

  return Mcp.pipe(Layer.provide(Changed), serve);
};

const FirstRelease = appWithRecords((record) => {
  const {
    environmentKey,
    key,
    ...event
  }: {
    readonly _tag: string;
    readonly environmentKey?: string;
    readonly key?: string;
  } = record.event;

  return { ...record, event };
});

const WithNames = appWithRecords((record) => ({
  ...record,
  actorName: "Ada",
  event: AuditEventSchema.cases["member.set"].make({
    projectId: ProjectIdSchema.make("019c0000-0000-7000-8000-000000000001"),
    role: "viewer",
    userId: UserIdSchema.make("bob"),
    userName: "Bob",
  }),
}));

const environmentIdOf = Effect.fnUntraced(function* (key: string) {
  const { environments, projects } = yield* Management;

  const [{ id: projectId }] = yield* Effect.filterOrFail(
    projects.list,
    Arr.isReadonlyArrayNonEmpty
  );

  const { id: environmentId } = yield* environments
    .list(projectId)
    .pipe(
      Effect.map(Arr.findFirst((one) => one.key === key)),
      Effect.flatMap(Effect.fromOption)
    );

  return { environmentId, projectId };
});

it.live("the assistant gets the key of an environment that is gone", () =>
  Effect.gen(function* () {
    const { entries } = yield* connectWithChanges;
    const { environments } = yield* Management;

    const staging = yield* environmentIdOf("staging");

    yield* environments.delete(staging);

    const afterDeletion = yield* entries({
      actorIds: ["admin"],
      subjects: ["flag"],
    });

    assert.deepStrictEqual(
      Arr.map(afterDeletion, ({ environment }) => environment),
      ["staging"]
    );
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("the assistant gets the names of people, if the log has them", () =>
  Effect.gen(function* () {
    const { entries } = yield* connectWithChanges;
    const log = yield* entries({ subjects: ["project"] });

    assert.deepStrictEqual(
      Arr.map(log, Struct.pick(["actorName", "type", "userId", "userName"])),
      [
        {
          actorName: "Ada",
          type: "member.set",
          userId: "bob",
          userName: "Bob",
        },
      ]
    );
  }).pipe(Effect.scoped, Effect.provide(WithNames))
);

it.live(
  "the assistant finds out what an entry of the first release is about",
  () =>
    Effect.gen(function* () {
      const { entries } = yield* connectWithChanges;
      const admin = yield* connect("admin");
      const { environments } = yield* Management;

      yield* admin.call("create_flag", { ...project, key: "dark-mode" });

      yield* admin.call("create_segment", { ...project, key: "beta" });

      const staging = yield* environmentIdOf("staging");
      const { environmentId } = staging;

      yield* environments.delete(staging);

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
    }).pipe(Effect.scoped, Effect.provide(FirstRelease))
);
