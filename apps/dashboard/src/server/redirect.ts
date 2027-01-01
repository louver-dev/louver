import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { AppRoute, afterSignIn, isPublic } from "#dashboard/routes.ts";

const paramsOf = (url: string) =>
  new URL(`http://localhost${url}`).searchParams;

const isAskedByAssistant = (url: string) => paramsOf(url).has("sig");

/** The address of `route` with the search of `url`, without the search keys in `keys`. The other keys stay as they are, also if no page knows them. */
export const withoutKeys = (
  route: typeof AppRoute.Type,
  url: string,
  keys: readonly string[]
) => {
  const path = AppRoute.printPath(route);

  const kept = Arr.filter(
    Arr.fromIterable(paramsOf(url)),
    ([key]) => !Arr.contains(keys, key)
  );

  return Arr.isArrayEmpty(kept)
    ? path
    : `${path}?${new URLSearchParams(kept).toString()}`;
};

/**
 * The address that a visitor gets instead of `url`: the sign-in for a page that needs
 * a user, and the flags of the first project for the start page. An assistant sends its user to
 * the sign-in, so that page stays also with a session.
 */
export const redirectOf = Effect.fnUntraced(
  function* (route: typeof AppRoute.Type, url: string) {
    if (isPublic(route) && !AppRoute.guards.SignIn(route)) {
      return Option.none<string>();
    }

    const louver = yield* LouverClient;

    const isSignedIn = yield* louver["users.current"]().pipe(
      Effect.as(true),
      Effect.catchTag("Unauthorized", () => Effect.succeed(false))
    );

    if (AppRoute.guards.SignIn(route)) {
      return isSignedIn && !isAskedByAssistant(url)
        ? Option.some(afterSignIn(route.search.next).address)
        : Option.none();
    }

    if (!isSignedIn) {
      return Option.some(
        AppRoute.SignIn.href({
          search: AppRoute.guards.Home(route) ? {} : { next: url },
        })
      );
    }

    if (!AppRoute.guards.Home(route)) {
      return Option.none();
    }

    const answer = yield* louver["projects.page"]({
      query: "",
      rows: 1,
    });

    return ("rows" in answer ? Arr.head(answer.rows) : Option.none()).pipe(
      Option.map(({ key }) =>
        AppRoute.Flags.href({ params: { projectKey: key } })
      )
    );
  },
  Effect.tapCause((cause) =>
    Effect.logError("The dashboard cannot read who is signed in", cause)
  ),
  Effect.orElseSucceed(() => Option.none<string>())
);
