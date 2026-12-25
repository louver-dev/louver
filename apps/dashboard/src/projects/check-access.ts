import * as Effect from "effect/Effect";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Query from "effect/ui/Query";

import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { ListProjects } from "./queries/list-projects.ts";

/**
 * Asks again who is signed in and which projects they see, after the server refused a request. The
 * workspace then leads to the sign-in or says that the project is not there.
 */
export const CheckAccess = Command.make("CheckAccess", {}, () =>
  Query.invalidate(GetCurrentUser, ListProjects).pipe(Effect.as(Component.noop))
);
