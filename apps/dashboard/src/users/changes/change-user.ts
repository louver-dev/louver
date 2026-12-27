import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";

import { ListMembers } from "../../projects/queries/list-members.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { ListProjects } from "../../projects/queries/list-projects.ts";
import { AppRoute } from "../../routes.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";
import { Change, ChangeProblemSchema, changeProblem } from "./change.ts";
import { RunRemoveTwoFactor } from "./run-remove-two-factor.ts";
import { RunRemoveUser } from "./run-remove-user.ts";
import { RunSetOwner } from "./run-set-owner.ts";

/**
 * Makes the change and gives the problem if it did not work. A user who is already gone counts as
 * removed. An owner who gives up their own rights goes to their profile, and one who removes
 * themselves goes to the sign-in.
 */
export class ChangeUser extends Command.Service<ChangeUser>()(
  "users/ChangeUser",
  {
    args: { change: Change, isOwn: Schema.Boolean },
    group: ["change"],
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
        Remove: ({ person }) =>
          remove({ userId: person.id }).pipe(
            Effect.catchTag("UserNotFound", () => Effect.void)
          ),
        RemoveTwoFactor: ({ person }) => removeTwoFactor({ userId: person.id }),
        TakeOwner: ({ person }) =>
          setOwner({ owner: false, userId: person.id }),
      });

      const showOwn = Change.match({
        GiveOwner: () => Effect.void,
        Remove: () =>
          Effect.andThen(
            router.replace(
              AppRoute.SignIn({ search: { notice: "account-removed" } })
            ),
            Query.invalidate(GetCurrentUser)
          ),
        RemoveTwoFactor: () => Query.invalidate(GetCurrentUser, ListPeople),
        TakeOwner: () =>
          Effect.andThen(
            router.replace(AppRoute.Profile()),
            Query.invalidate(GetCurrentUser, ListPeople, ListProjects)
          ),
      });

      const showOther = Change.match({
        GiveOwner: () => Query.invalidate(ListPeople),
        Remove: () => Query.invalidate(ListMembers, ListPeople),
        RemoveTwoFactor: () => Query.invalidate(ListPeople),
        TakeOwner: () => Query.invalidate(ListPeople),
      });

      return ({ change, isOwn }) =>
        send(change).pipe(
          Effect.andThen(
            Effect.uninterruptible(isOwn ? showOwn(change) : showOther(change))
          ),
          Effect.match({
            onFailure: Fn.flow(changeProblem, Option.some),
            onSuccess: () => Option.none(),
          }),
          Effect.tap(
            Option.match({
              onNone: () => Effect.void,
              onSome: () => Query.invalidate(ListPeople),
            })
          )
        );
    })
  ).pipe(
    Layer.provide([
      changeLayer(RunRemoveTwoFactor),
      changeLayer(RunRemoveUser),
      changeLayer(RunSetOwner),
    ])
  );
}
