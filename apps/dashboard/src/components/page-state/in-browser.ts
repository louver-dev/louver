import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

/** Gives the `message` once a component runs in the browser, for work that the server leaves out. */
export const inBrowser = <M>(message: M) =>
  Subscription.make("InBrowser", Stream.succeed(message));
