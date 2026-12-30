import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Router from "effect/ui/Router";

/**
 * Opens a page in the place of the current one, at exactly this address. `Router.replace` would
 * leave out every part of the address that the route does not know.
 */
export class OpenAddress extends Command.Service<OpenAddress>()(
  "workspace/OpenAddress",
  { args: { address: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      ({ navigate }) =>
        ({ address }) =>
          Effect.as(navigate(address, { replace: true }), Component.noop)
    )
  );
}
