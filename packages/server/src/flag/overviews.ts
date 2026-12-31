import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { rememberItems } from "#server/watch/remember-items.ts";
import type { ItemMemory } from "#server/watch/remember-items.ts";
import { visibleItems } from "#server/watch/visible-items.ts";

import { flagOverviewReader } from "./overview.ts";
import type { FlagOverview } from "./overview.ts";

/** The flags of the projects that people look at. Everything that reads them shares this memory. It does not check the role of the caller. */
export class FlagOverviews extends Context.Service<
  FlagOverviews,
  ItemMemory<FlagOverview, ProjectNotFound>
>()("@louver/server/flag/overviews/FlagOverviews") {
  static readonly layer = Layer.effect(
    this,
    flagOverviewReader.pipe(Effect.flatMap((read) => rememberItems(read)))
  );
}

/** Reads the flags of a project, as `visibleItems` does. */
export const visibleOverviewReader = Effect.map(FlagOverviews, (memory) =>
  visibleItems(memory)
);
