import * as Effect from "effect/Effect";
import * as Command from "effect/ui/Command";
import * as Router from "effect/ui/Router";

/** Loads the page again from the server, which leads to the sign-in and back if the session is over. */
export class ReloadPage extends Command.Service<ReloadPage>()(
  "components/ReloadPage",
  {
    args: {},
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      ({ load, location }) =>
        () =>
          load(location().url)
    )
  );
}
