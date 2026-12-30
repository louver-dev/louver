import type * as Effect from "effect/Effect";

import { takeBackUnseen } from "#dashboard/session/take-back.ts";

/** Runs a change whose answer has a link with which a user sets a password. If the person leaves before the answer arrives, the tab says that nobody has seen the link. The link keeps working. */
export const tellUnseenLink =
  <Args, A, E, R>(create: (args: Args) => Effect.Effect<A, E, R>) =>
  (args: Args) =>
    takeBackUnseen(create(args), () => ({ thing: "link" }));
