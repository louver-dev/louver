import type { ProjectId } from "@louver/contracts/id";
import { Database } from "@louver/db/database";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { backUp } from "./backup.ts";
import {
  checkout,
  editFlag,
  named,
  outcomeOf,
  serving,
  servingSegment,
  testers,
  withMembers,
} from "./shop.ts";

export const WriteSchema = Schema.Struct({
  environment: Schema.Literals(["production", "staging"]),
  isRead: Schema.Boolean,
  kind: Schema.Literals([
    "backUp",
    "deleteEnvironment",
    "deleteFlag",
    "deleteSegment",
    "editFlag",
    "restore",
    "rollBack",
    "saveFlag",
    "saveSegment",
  ]),
  value: Schema.Literals(["ada", "bob"]),
});

export type Write = typeof WriteSchema.Type;

const configs = { ada: serving("beta"), bob: servingSegment("testers") };

const findOrCreate = <Item extends { readonly key: string }, E, R>(
  list: Effect.Effect<readonly Item[], E, R>,
  create: Effect.Effect<Item, E, R>,
  searched: string
) =>
  Effect.flatMap(list, (items) =>
    Option.match(
      Arr.findFirst(items, ({ key }) => key === searched),
      { onNone: () => create, onSome: Effect.succeed }
    )
  );

/** Makes random changes in a project. A flag, a segment or an environment that a change needs is created first if it is missing. */
export const writerOf = Effect.fnUntraced(function* (projectId: ProjectId) {
  const environments = yield* Environments;
  const flags = yield* Flags;
  const segments = yield* Segments;
  const { transaction } = yield* Database;
  const backup = yield* Effect.flatMap(backUp(projectId), Ref.make);

  const flagRef = Effect.map(
    findOrCreate(
      flags.list(projectId),
      flags.create({ ...checkout, projectId }),
      checkout.key
    ),
    ({ id }) => ({ flagId: id, projectId })
  );

  const segmentRef = Effect.map(
    findOrCreate(
      segments.list(projectId),
      segments.create({ ...testers, projectId }),
      testers.key
    ),
    ({ id }) => ({ projectId, segmentId: id })
  );

  return Effect.fnUntraced(function* ({ environment, kind, value }: Write) {
    const environmentRef = Effect.map(
      findOrCreate(
        environments.list(projectId),
        environments.create({ ...named(environment), projectId }),
        environment
      ),
      ({ id }) => ({ environmentId: id, projectId })
    );

    const saveSegment = Effect.gen(function* () {
      const ref = { ...(yield* segmentRef), ...(yield* environmentRef) };
      const { revision } = yield* segments.getConfig(ref);

      yield* segments.saveConfig({
        ...ref,
        config: withMembers(value),
        expectedRevision: revision,
      });
    });

    const saveFlag = Effect.gen(function* () {
      yield* segmentRef;

      const ref = { ...(yield* flagRef), ...(yield* environmentRef) };
      const { revision } = yield* flags.getConfig(ref);

      yield* flags.saveConfig({
        ...ref,
        config: configs[value],
        expectedRevision: revision,
      });
    });

    const writes = {
      backUp: Effect.flatMap(backUp(projectId), (next) =>
        Ref.set(backup, next)
      ),
      editFlag: Effect.flatMap(flagRef, (ref) =>
        editFlag(ref, { clientSide: value === "ada", tags: [value] })
      ),
      restore: backup.pipe(
        Ref.get,
        Effect.flatMap(({ restore }) => restore)
      ),
      rollBack: saveFlag.pipe(
        Effect.andThen(flags.overview(projectId)),
        Effect.andThen(segments.overview(projectId)),
        Effect.andThen(Effect.fail(new Cause.NoSuchElementError())),
        transaction
      ),
      deleteEnvironment: Effect.flatMap(environmentRef, environments.delete),
      deleteFlag: Effect.flatMap(flagRef, flags.delete),
      deleteSegment: Effect.flatMap(segmentRef, segments.delete),
      saveFlag,
      saveSegment,
    };

    yield* writes[kind];
  }, outcomeOf);
});
