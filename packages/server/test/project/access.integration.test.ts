import { assert } from "@effect/vitest";
import type { ProjectId } from "@louver/contracts/id";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { Database } from "@louver/db/database";
import { Access } from "@louver/server/access";
import { AuditLog } from "@louver/server/audit-log";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Members } from "@louver/server/members";
import { Projects } from "@louver/server/projects";
import { SdkKeys } from "@louver/server/sdk-keys";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";

import { SegmentUses } from "#server/flag/segment-uses.ts";
import { SdkKeyList } from "#server/sdk/key-list.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  editFlag,
  named,
  newId,
  newUser,
  outcomeOf,
  serveFirst,
  testers,
  withMembers,
} from "#test/setup/shop.ts";

const { name } = named("new");

const callers = ["stranger", ...ProjectRoleSchema.literals, "owner"] as const;

const actAs = Effect.fnUntraced(function* (
  caller: (typeof callers)[number],
  projectId: ProjectId
) {
  const members = yield* Members;
  const userId = yield* newUser;

  if (caller === "owner") {
    return { roles: Effect.succeed("everything" as const) };
  }

  if (caller !== "stranger") {
    yield* members.set({ role: caller, projectId, userId });
  }

  return { roles: members.rolesOf(userId) };
});

const undoing = <A, E extends { readonly _tag: string }, R>(
  write: Effect.Effect<A, E, R>
) =>
  Effect.flatMap(Database, (db) =>
    outcomeOf(write).pipe(
      Effect.flatMap((outcome) => Effect.fail(outcome)),
      db.transaction,
      Effect.flip
    )
  );

const outcomesOf = (
  operations: Readonly<
    Record<string, Effect.Effect<unknown, { readonly _tag: string }, Flags>>
  >,
  access: (typeof Access)["Service"]
) =>
  Effect.all(
    Fn.pipe(
      operations,
      Record.toEntries,
      Arr.map(
        ([title, operation]) =>
          [
            title,
            undoing(operation).pipe(Effect.provideService(Access, access)),
          ] as const
      ),
      Record.fromEntries
    ),
    { concurrency: 1 }
  );

const makeOperations = Effect.gen(function* () {
  const auditLog = yield* AuditLog;
  const environments = yield* Environments;
  const flags = yield* Flags;
  const members = yield* Members;
  const projects = yield* Projects;
  const sdkKeyList = yield* SdkKeyList;
  const sdkKeys = yield* SdkKeys;
  const segments = yield* Segments;
  const { find } = yield* SegmentUses;
  const shop = yield* createShop;
  const { flag, inProduction, inStaging, projectId } = shop;
  const member = { projectId, userId: yield* newUser };
  const ref = { flagId: flag.id, projectId };
  const production = { environmentId: inProduction.environmentId, projectId };

  const { key } = yield* sdkKeys.create({
    ...production,
    kind: "server",
    name,
  });

  yield* members.set({ ...member, role: "viewer" });

  const { id: segmentId } = yield* segments.create({ ...testers, projectId });
  const segment = { projectId, segmentId };
  const testersInProduction = { ...production, segmentId };

  const save = (where: typeof inProduction) => serveFirst(where, "beta");

  const saveMembers = (environmentId: typeof inProduction.environmentId) =>
    segments.saveConfig({
      ...segment,
      config: withMembers("ada"),
      environmentId,
      expectedRevision: 0,
    });

  const newKey = yield* newId;

  const operations = {
    "auditLog.ofInstallation": auditLog.ofInstallation({}),
    "auditLog.ofProject": auditLog.ofProject({ projectId }),
    "flags.evaluate": flags.evaluate({ ...inProduction, context: {} }),
    "segments.get": segments.get(segment),
    "segments.getConfig": segments.getConfig(testersInProduction),
    "segments.history": segments.history(testersInProduction),
    "segments.list": segments.list(projectId),
    "segments.overview": segments.overview(projectId),
    "segments.uses": find({ ...segment, onlyOn: false, rows: 1 }),
    "environments.list": environments.list(projectId),
    "flags.get": flags.get(ref),
    "flags.getConfig": flags.getConfig(inProduction),
    "flags.history": flags.history(inProduction),
    "flags.list": flags.list(projectId),
    "flags.overview": flags.overview(projectId),
    "flags.page": flags.page({ projectId }),
    "sdkKeys.page": sdkKeyList.page({ ...production, query: "", rows: 50 }),
    "environments.create": environments.create({ ...named("new"), projectId }),
    "environments.delete": environments.delete(production),
    "environments.rename": environments.rename({ ...production, name }),
    "environments.setAdminsOnly": environments.setAdminsOnly({
      ...production,
      adminsOnly: false,
    }),
    "flags.create": flags.create({ ...checkout, ...named("new"), projectId }),
    "flags.delete": flags.delete(ref),
    "flags.saveConfig in production": save(inProduction),
    "flags.saveConfig in staging": save(inStaging),
    "flags.update of its name": editFlag(ref, { name }),
    "flags.update of what it serves": editFlag(ref, { clientSide: true }),
    "members.add": Effect.flatMap(newUser, (userId) =>
      members.add({ role: "viewer", projectId, userId })
    ),
    "members.roleOf": members.roleOf(member),
    "members.remove": members.remove(member),
    "members.set": members.set({ ...member, role: "admin" }),
    "projects.create": projects.create(named(newKey)),
    "projects.delete": projects.delete(projectId),
    "projects.rename": projects.rename({ name, projectId }),
    "sdkKeys.create": sdkKeys.create({ ...production, kind: "client", name }),
    "sdkKeys.delete": sdkKeys.delete({ ...production, sdkKeyId: key.id }),
    "segments.create": segments.create({
      ...testers,
      ...named("new"),
      projectId,
    }),
    "segments.delete": segments.delete(segment),
    "segments.saveConfig in production": saveMembers(
      inProduction.environmentId
    ),
    "segments.saveConfig in staging": saveMembers(inStaging.environmentId),
    "segments.update": segments.update({
      ...segment,
      ...testers,
      expectedRevision: 1,
    }),
  };

  const outcomesFor = (caller: (typeof callers)[number]) =>
    Effect.flatMap(actAs(caller, projectId), (access) =>
      outcomesOf(operations, access)
    );

  return {
    all: Effect.forEach(callers, outcomesFor, { concurrency: 1 }).pipe(
      Effect.map((outcomes) =>
        Fn.pipe(
          operations,
          Record.keys,
          Arr.map(
            (title) =>
              [title, Arr.map(outcomes, (outcome) => outcome[title])] as const
          ),
          Record.fromEntries
        )
      )
    ),
    production,
  };
});

const allowedFrom = (caller: (typeof callers)[number]) =>
  Arr.map(callers, (_, rank) => {
    if (rank >= callers.indexOf(caller)) {
      return "Success";
    }

    return rank === 0 ? "ProjectNotFound" : "Forbidden";
  });

const onlyOwner = Arr.map(callers, (caller) =>
  caller === "owner" ? "Success" : "Forbidden"
);

const expected = {
  "auditLog.ofInstallation": onlyOwner,
  "auditLog.ofProject": allowedFrom("viewer"),
  "environments.create": allowedFrom("admin"),
  "environments.delete": allowedFrom("admin"),
  "environments.list": allowedFrom("viewer"),
  "environments.rename": allowedFrom("admin"),
  "environments.setAdminsOnly": allowedFrom("admin"),
  "flags.create": allowedFrom("editor"),
  "flags.delete": allowedFrom("editor"),
  "flags.evaluate": allowedFrom("viewer"),
  "flags.get": allowedFrom("viewer"),
  "flags.getConfig": allowedFrom("viewer"),
  "flags.history": allowedFrom("viewer"),
  "flags.list": allowedFrom("viewer"),
  "flags.overview": allowedFrom("viewer"),
  "flags.page": allowedFrom("viewer"),
  "flags.saveConfig in production": allowedFrom("editor"),
  "flags.saveConfig in staging": allowedFrom("editor"),
  "flags.update of its name": allowedFrom("editor"),
  "flags.update of what it serves": allowedFrom("editor"),
  "members.add": allowedFrom("admin"),
  "members.roleOf": allowedFrom("viewer"),
  "members.remove": allowedFrom("admin"),
  "members.set": allowedFrom("admin"),
  "projects.create": onlyOwner,
  "projects.delete": allowedFrom("admin"),
  "projects.rename": allowedFrom("admin"),
  "sdkKeys.create": allowedFrom("admin"),
  "sdkKeys.delete": allowedFrom("admin"),
  "sdkKeys.page": allowedFrom("viewer"),
  "segments.create": allowedFrom("editor"),
  "segments.delete": allowedFrom("editor"),
  "segments.get": allowedFrom("viewer"),
  "segments.getConfig": allowedFrom("viewer"),
  "segments.history": allowedFrom("viewer"),
  "segments.list": allowedFrom("viewer"),
  "segments.overview": allowedFrom("viewer"),
  "segments.saveConfig in production": allowedFrom("editor"),
  "segments.saveConfig in staging": allowedFrom("editor"),
  "segments.update": allowedFrom("editor"),
  "segments.uses": allowedFrom("viewer"),
};

const WithLists = Layer.mergeAll(SdkKeyList.layer, SegmentUses.layer).pipe(
  Layer.provideMerge(Services)
);

onSqlite(WithLists, (it) => {
  it.effect(
    "each role may do what it is for, and strangers see nothing",
    () =>
      Effect.gen(function* () {
        const { all } = yield* makeOperations;

        const allowed = yield* all;

        assert.deepStrictEqual(allowed, expected);
      }),
    30_000
  );

  it.effect(
    "only admins change what an environment for admins serves",
    () =>
      Effect.gen(function* () {
        const environments = yield* Environments;
        const { all, production } = yield* makeOperations;

        yield* environments.setAdminsOnly({ ...production, adminsOnly: true });

        const allowed = yield* all;

        assert.deepStrictEqual(allowed, {
          ...expected,
          "flags.delete": allowedFrom("admin"),
          "flags.saveConfig in production": allowedFrom("admin"),
          "flags.update of what it serves": allowedFrom("admin"),
          "segments.delete": allowedFrom("admin"),
          "segments.saveConfig in production": allowedFrom("admin"),
        });
      }),
    30_000
  );

  it.effect("a member finds their own projects in the list", () =>
    Effect.gen(function* () {
      const projects = yield* Projects;
      const { projectId } = yield* createShop;

      yield* createShop;

      const listAs = Effect.fnUntraced(function* (
        caller: (typeof callers)[number]
      ) {
        const access = yield* actAs(caller, projectId);

        const list = yield* projects.list.pipe(
          Effect.provideService(Access, access)
        );

        return Arr.map(list, ({ id }) => id);
      });

      const ofStranger = yield* listAs("stranger");

      assert.deepStrictEqual(ofStranger, []);

      const ofViewer = yield* listAs("viewer");

      assert.deepStrictEqual(ofViewer, [projectId]);
    })
  );
});
