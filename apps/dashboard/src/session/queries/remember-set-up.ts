import * as Effect from "effect/Effect";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";

import { IsSetUp } from "./is-set-up.ts";

/**
 * Lets `IsSetUp` say yes as soon as the first user is there. To load it again is not enough: the
 * page that asks for it goes away, and that stops the request.
 */
export class RememberSetUp extends Command.Service<RememberSetUp>()(
  "session/RememberSetUp",
  {
    invalidates: () => [IsSetUp],
    writes: () => [IsSetUp.set({}, true)],
  }
) {
  static readonly layer = this.toLayer(() => Effect.succeed(Component.noop));
}
