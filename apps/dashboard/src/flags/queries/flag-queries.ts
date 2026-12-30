import * as Layer from "effect/Layer";

import { CountFlags } from "./count-flags.ts";
import { CurrentTime } from "./current-time.ts";
import { EvaluateFlag } from "./evaluate-flag.ts";
import { ExistingFlags } from "./existing-flags.ts";
import { ListRevisions } from "./list-revisions.ts";
import { WatchFlags } from "./watch-flags.ts";

/** The queries that only what belongs to the flags uses. */
export const FlagQueries = Layer.mergeAll(
  CountFlags.layer,
  CurrentTime.layer,
  EvaluateFlag.layer,
  ExistingFlags.layer,
  ListRevisions.layer,
  WatchFlags.layer
);
