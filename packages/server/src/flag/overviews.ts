import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { rememberItems } from "#server/watch/remember-items.ts";
import type { ItemMemory } from "#server/watch/remember-items.ts";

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
