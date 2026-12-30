import { FoundFlagSchema, NoFlagSchema } from "@louver/contracts/flag/by-key";
import { SamePageSchema } from "@louver/contracts/flag/list/answer";
import type { FlagCountSchema } from "@louver/contracts/flag/list/count";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { digestMaker } from "#server/watch/digest.ts";

import { FlagOverviews, visibleOverviewReader } from "./overviews.ts";

/** Answers questions about the flags of a project, without a list. Everything fails with `ProjectNotFound` if the caller has no role in the project. */
export class FlagLookup extends Context.Service<
  FlagLookup,
  {
    /** The flag with a key, in every environment, or that the project has none. Pass the digest of the flag that you have as `known`, and you get `Same` if it is still right. */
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
      const digestOf = yield* digestMaker;
      const digestOfFlag = digestOf(FlagOverviewSchema);
      const overviewOf = yield* visibleOverviewReader;

      return FlagLookup.of({
        byKey: Effect.fn("FlagLookup.byKey")(function* ({
          key,
          known,
          projectId,
        }) {
          const { items, version } = yield* overviewOf(projectId);
          const found = Arr.findFirst(items, (flag) => flag.key === key);

          if (Option.isNone(found)) {
            return NoFlagSchema.make({ version });
          }

          const flag = found.value;
          const digest = yield* digestOfFlag(flag);

          return digest === known
            ? SamePageSchema.make({ version })
            : FoundFlagSchema.make({ digest, flag, version });
        }),
        count: Effect.fn("FlagLookup.count")(function* ({ projectId }) {
          const { items, version } = yield* overviewOf(projectId);

          return { total: items.length, version };
        }),
      });
    })
  ).pipe(Layer.provide([Digest.layerWebCrypto, FlagOverviews.layer]));
}
