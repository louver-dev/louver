import * as Layer from "effect/Layer";

import { CurrentTime } from "#dashboard/api/current-time.ts";

import { CountFlags } from "./count-flags.ts";
import { EvaluateFlag } from "./evaluate-flag.ts";
import { ExistingPlaces } from "./existing-places.ts";
import { ListRevisions } from "./list-revisions.ts";

/** The queries that only what belongs to the flags uses. */
export const FlagQueries = Layer.mergeAll(
  CountFlags.layer,
  CurrentTime.layer,
  EvaluateFlag.layer,
  ExistingPlaces.layer,
  ListRevisions.layer
);
