import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Router from "effect/ui/Router";

import { ListRevisions } from "#dashboard/flags/queries/list-revisions.ts";
import { ListEntries } from "#dashboard/projects/audit-log/list-entries.ts";
import { staleFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { GetOwnRole } from "#dashboard/projects/queries/project/get-own-role.ts";
import { ListMembers } from "#dashboard/projects/queries/project/list-members.ts";
import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";
import { stalePeople } from "#dashboard/projects/queries/project/stale-people.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

import { Change, ChangeProblemSchema, changeProblem } from "./change.ts";
import { RunRemoveTwoFactor } from "./run-remove-two-factor.ts";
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
    args: { change: Change, isOwn: Schema.Boolean },
    group: ["change"],
    invalidates: ({ isOwn }) => [
      GetOwnRole,
      ListEntries,
      ListMembers,
      ListRevisions,
      ...staleFlags(),
      ...stalePeople(),
      ...(isOwn ? [GetCurrentUser, ListProjects] : []),
    ],
    success: Schema.Option(ChangeProblemSchema),
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const remove = yield* RunRemoveUser;
      const removeTwoFactor = yield* RunRemoveTwoFactor;
      const router = yield* Router.Router;
      const setOwner = yield* RunSetOwner;

      const send = Change.match({
        GiveOwner: ({ person }) => setOwner({ owner: true, userId: person.id }),
        Remove: ({ person }) => remove({ userId: person.id }),
        RemoveTwoFactor: ({ person }) => removeTwoFactor({ userId: person.id }),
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

      return ({ change, isOwn }) =>
        send(change).pipe(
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
      RunRemoveUser.live,
      changeLayer(RunSetOwner),
    ])
  );
}
