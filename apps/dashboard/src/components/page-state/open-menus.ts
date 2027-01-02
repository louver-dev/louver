import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";

/** For menus of which only one is open at a time: the one that is open after `menu` opens or closes. */
export const oneOpen =
  <A>(menu: A, isOpen: boolean) =>
  (open: Option.Option<A>) =>
    isOpen ? Option.some(menu) : Option.filter(open, (other) => other !== menu);

/**
 * Sends the message when a person goes back or forward and the component stays on the page. Use it to
 * close menus, filters and lists of choices. A component that leaves the page and comes back does not
 * get it, so its `restore` has to close them too.
 */
export const afterBack = <M>(message: M) =>
  Subscription.make(
    "AfterBack",
    Router.Router.pipe(
      Effect.map(({ changes }) =>
        changes.pipe(
          Stream.changesWith((last, next) => last.index === next.index),
          Stream.drop(1),
          Stream.filter(({ action }) => action === "pop"),
          Stream.map(() => message)
        )
      ),
      Stream.unwrap
    )
  );
