import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { LouverClient } from "../api/services/louver-client.ts";
import { AppRoute, isPublic, pageAfterSignIn } from "../routes.ts";

const isAskedByAssistant = (url: string) =>
  new URL(url, "http://localhost").searchParams.has("sig");

const wholeAddress = (next: string) => {
  const { pathname, search } = new URL(next, "http://localhost");

  return `${pathname}${search}`;
};

const addressAfterSignIn = (next = "/") => {
  const page = pageAfterSignIn(next);

  return AppRoute.guards.Consent(page)
    ? wholeAddress(next)
    : AppRoute.print(page);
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
        ? Option.some(addressAfterSignIn(route.search.next))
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

    const projects = yield* louver["projects.list"]();

    return Arr.head(projects).pipe(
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
