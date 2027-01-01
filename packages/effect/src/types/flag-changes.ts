import type { Descriptions } from "@louver/core/description/description";
import type * as Effect from "effect/Effect";

import type { Person } from "#effect/database.ts";

import type { Editor } from "./editor.ts";

/**
 * Changes flags.
 *
 * @typeParam Described - The attributes of each kind, if the app described them.
 */
export interface FlagChanges<Described extends Descriptions | undefined> {
  /** Returns the changes that a person of your app can make. Your app checks who it is and which role it has. */
  readonly as: (person: Person) => Editor<Described>;
  /** Loads the flags now. Use it when another process says that it changed them, if 5 seconds are too long. If that fails, the log says why, and the flags keep their last values. */
  readonly refresh: Effect.Effect<void>;
}
