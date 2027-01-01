import type { Person } from "@louver/core/change/step";
import type { Descriptions } from "@louver/core/description/description";
import type * as Effect from "effect/Effect";

import type { Editor } from "./editor.ts";

/**
 * Changes flags.
 *
 * @typeParam Described - The attributes of each kind, if the app described them.
 */
export interface FlagChanges<
  Described extends Descriptions | undefined = undefined,
> {
  /** Returns the changes that a person of your app can make. Your app checks who it is and which role it has. Louver reads the id and the role once, here. Call it again if the role changes. */
  readonly as: (person: Person) => Editor<Described>;
  /**
   * Answers browsers with `createClient`, and other services. They need an SDK key from `createSdkKey`. If your app has an `HttpRouter`, use `flagRoutes` from `@louver/effect/LouverHttp` instead.
   *
   * Give it every `GET`, `POST`, `PUT` and `OPTIONS` request to `/louver/sdk/`. Do not read the body before. When the client leaves, cancel the body of the response. All responses end with the layer.
   */
  readonly handler: (request: Request) => Effect.Effect<Response>;
  /** Loads the flags now. Use it when another process says that it changed them, if 5 seconds are too long. If that fails, the log says why, and the flags keep their last values. */
  readonly refresh: Effect.Effect<void>;
}
