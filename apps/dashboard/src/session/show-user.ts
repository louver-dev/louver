import type { UserId } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

import { ShownUser } from "#dashboard/api/shown-user.ts";

/** While a page shows the data of this user, the server refuses its requests if somebody else is signed in. */
export const showUser = (userId: UserId) =>
  Subscription.make("ShowUser", userId, () =>
    ShownUser.pipe(
      Effect.flatMap((shown) =>
        Effect.acquireRelease(Ref.set(shown, Option.some(userId)), () =>
          Ref.set(shown, Option.none())
        )
      ),
      Effect.as(Stream.never),
      Stream.unwrap
    )
  );
