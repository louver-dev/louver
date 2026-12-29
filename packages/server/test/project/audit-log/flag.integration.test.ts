import { assert } from "@effect/vitest";
import type { AuditFilterSchema } from "@louver/contracts/audit-filter";
import { NameSchema } from "@louver/contracts/text";
import { Actor } from "@louver/server/actor";
import { databaseAudit } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { onEachDatabase } from "../../setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  editFlag,
  named,
  serving,
} from "../../setup/shop.ts";

onEachDatabase(Services.pipe(Layer.provide(databaseAudit)), (it) => {
  it.effect("selects the changes of one flag, also after its deletion", () =>
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const flags = yield* Flags;
      const { flag, inProduction, inStaging, projectId } = yield* createShop;
      const { id: flagId } = flag;

      const other = yield* flags.create({
        ...checkout,
        ...named("search"),
        projectId,
      });

      yield* Effect.forEach(
        [inProduction, inStaging, { ...inProduction, flagId: other.id }],
        (ref) =>
          flags.saveConfig({
            ...ref,
            config: serving("beta"),
            expectedRevision: 0,
          }),
        { concurrency: 1 }
      );

      yield* editFlag(
        { flagId, projectId },
        { name: NameSchema.make("New") }
      ).pipe(Effect.provideService(Actor, "ann"));

      yield* flags.delete({ flagId, projectId });

      const select = (filter: typeof AuditFilterSchema.Type) =>
        log
          .ofProject({ flagIds: [flagId], ...filter, projectId })
          .pipe(Effect.map(Arr.map(({ event }) => event._tag)));

      const selected = yield* Effect.all(
        {
          actor: select({ actorIds: ["ann"] }),
          both: select({ flagIds: [flagId, other.id], subjects: [] }),
          environment: select({
            environmentIds: [inStaging.environmentId],
            subjects: ["flag"],
          }),
          flag: select({}),
          segments: select({ subjects: ["segment"] }),
        },
        { concurrency: 1 }
      );

      assert.deepStrictEqual<unknown>(selected, {
        actor: ["flag.updated"],
        both: [
          "flag.deleted",
          "flag.updated",
          "flagConfig.saved",
          "flagConfig.saved",
          "flagConfig.saved",
          "flag.created",
          "flag.created",
        ],
        environment: ["flagConfig.saved"],
        flag: [
          "flag.deleted",
          "flag.updated",
          "flagConfig.saved",
          "flagConfig.saved",
          "flag.created",
        ],
        segments: [],
      });
    })
  );
});
