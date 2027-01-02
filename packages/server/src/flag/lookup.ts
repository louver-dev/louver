import { FoundFlagSchema, NoFlagSchema } from "@louver/contracts/flag/by-key";
import type { FlagCountSchema } from "@louver/contracts/flag/list/count";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { SamePageSchema } from "@louver/contracts/list/answer";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";

import { itemByKey, visibleItems } from "#server/watch/visible-items.ts";

import { peopleInFlag } from "./overview.ts";
import type { FlagOverview } from "./overview.ts";
import { FlagOverviews } from "./overviews.ts";

/** Answers questions about the flags of a project, without a list. Everything fails with `ProjectNotFound` if the caller has no role in the project. */
export class FlagLookup extends Context.Service<
  FlagLookup,
  {
    /** The flag with a key, in every environment and with the names of the people in it, or that the project has none. Pass the digest of the flag that you have as `known`, and you get `Same` if it is still right. */
    readonly byKey: (question: {
      readonly key: EntityKey;
      readonly known?: string;
      readonly projectId: ProjectId;
    }) => Effect.Effect<
      | typeof FoundFlagSchema.Type
      | typeof NoFlagSchema.Type
      | typeof SamePageSchema.Type,
      ProjectNotFound
    >;
    /** How many flags the project has. */
    readonly count: (project: {
      readonly projectId: ProjectId;
    }) => Effect.Effect<typeof FlagCountSchema.Type, ProjectNotFound>;
  }
>()("@louver/server/flag/lookup/FlagLookup") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const overviewOf = yield* Effect.map(FlagOverviews, visibleItems);

      const byKey = yield* itemByKey({
        found: (flag, about) => FoundFlagSchema.make({ ...about, flag }),
        idsIn: peopleInFlag,
        none: (about) => NoFlagSchema.make(about),
        read: overviewOf,
        shown: FlagOverviewSchema,
        shownOf: Fn.identity<FlagOverview>,
      });

      return FlagLookup.of({
        byKey: Effect.fn("FlagLookup.byKey")(function* (question) {
          return yield* byKey(question);
        }),
        count: Effect.fn("FlagLookup.count")(function* ({ projectId }) {
          const { items, version } = yield* overviewOf(projectId);

          return { total: items.length, version };
        }),
      });
    })
  ).pipe(Layer.provide([Digest.layerWebCrypto, FlagOverviews.layer]));
}
