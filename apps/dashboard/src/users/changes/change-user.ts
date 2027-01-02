import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Router from "effect/ui/Router";

import { GetOwnRole } from "#dashboard/projects/queries/project/get-own-role.ts";
import { staleNames } from "#dashboard/projects/queries/project/stale-names.ts";
import { staleProjects } from "#dashboard/projects/queries/projects/stale-projects.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

import { Change, ChangeProblemSchema, changeProblem } from "./change.ts";
import { RunRemoveTwoFactor } from "./run-remove-two-factor.ts";
import { RunRemoveUserWithName } from "./run-remove-user-with-name.ts";
import { RunRemoveUser } from "./run-remove-user.ts";
import { RunSetOwner } from "./run-set-owner.ts";

/**
 * Makes the change and gives the problem if it did not work. A user who is already gone counts as
 * removed. An owner who gives up their own rights goes to their profile, and one who removes
 * themselves goes to the sign-in, if they are still on the page.
 */
export class ChangeUser extends Command.Service<ChangeUser>()(
  "users/ChangeUser",
  {
    args: {
      change: Change,
      isOwn: Schema.Boolean,
      /** Whether the audit log also loses the name of a user whom this change removes. */
      removeName: Schema.Boolean,
    },
    group: ["change", "removeName"],
    invalidates: ({ isOwn }) => [
      GetOwnRole,
      ...staleNames(),
      ...(isOwn ? [GetCurrentUser, ...staleProjects()] : []),
    ],
    success: Schema.Option(ChangeProblemSchema),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const remove = yield* RunRemoveUser;
      const removeTwoFactor = yield* RunRemoveTwoFactor;
      const removeWithName = yield* RunRemoveUserWithName;
      const router = yield* Router.Router;
      const setOwner = yield* RunSetOwner;

      const send = (change: typeof Change.Type, removeName: boolean) =>
        Change.match(change, {
          GiveOwner: ({ person }) =>
            setOwner({ owner: true, userId: person.id }),
          Remove: ({ person }) =>
            (removeName ? removeWithName : remove)({ userId: person.id }),
          RemoveTwoFactor: ({ person }) =>
            removeTwoFactor({ userId: person.id }),
          TakeOwner: ({ person }) =>
            setOwner({ owner: false, userId: person.id }),
        });

      const goOn = Change.match({
        GiveOwner: () => Effect.void,
        Remove: () =>
          router.replace(
            AppRoute.SignIn({ search: { notice: "account-removed" } })
          ),
        RemoveTwoFactor: () => Effect.void,
        TakeOwner: () => router.replace(AppRoute.Profile()),
      });

      return ({ change, isOwn, removeName }) =>
        send(change, removeName).pipe(
          Effect.andThen(isOwn ? goOn(change) : Effect.void),
          Effect.match({
            onFailure: Fn.flow(changeProblem, Option.some),
            onSuccess: () => Option.none(),
          })
        );
    })
  ).pipe(
    Layer.provide([
      changeLayer(RunRemoveTwoFactor),
      RunRemoveUserWithName.live,
      RunRemoveUser.live,
      changeLayer(RunSetOwner),
    ])
  );
}
