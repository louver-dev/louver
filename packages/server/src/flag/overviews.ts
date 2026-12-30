import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectId } from "@louver/contracts/id";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { requireVisible } from "#server/project/access.ts";
import { rememberItems } from "#server/watch/remember-items.ts";

import { flagOverviewReader } from "./overview.ts";

const make = Effect.gen(function* () {
  return yield* rememberItems({
    item: FlagOverviewSchema,
    read: yield* flagOverviewReader,
  });
});

/** The flags of the projects that people look at. Everything that reads them shares this memory. It does not check the role of the caller. */
export class FlagOverviews extends Context.Service<
  FlagOverviews,
  Effect.Success<typeof make>
>()("@louver/server/flag/overviews/FlagOverviews") {
  static readonly layer = Layer.effect(this, make).pipe(
    Layer.provide(Digest.layerWebCrypto)
  );
}

/** Reads the flags of a project for a caller, and the version of the project that they are from or a later state. It fails with `ProjectNotFound` if the caller has no role in the project. */
export const visibleOverviewReader = Effect.map(FlagOverviews, ({ latest }) =>
  Effect.fnUntraced(function* (projectId: ProjectId) {
    yield* requireVisible(projectId);

    const { overview, version } = yield* latest(projectId).pipe(
      Effect.catchTag("EffectDrizzleQueryError", Effect.die)
    );

    return { items: overview.items, version };
  })
);
