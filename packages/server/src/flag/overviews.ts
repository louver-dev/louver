import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { rememberItems } from "#server/watch/remember-items.ts";
import { visibleItems } from "#server/watch/visible-items.ts";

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

/** Reads the flags of a project, as `visibleItems` does. */
export const visibleOverviewReader = Effect.map(FlagOverviews, (memory) =>
  visibleItems(memory)
);
