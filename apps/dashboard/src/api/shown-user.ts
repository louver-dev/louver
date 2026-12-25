import { expectedUserHeader } from "@louver/contracts/user/expected-user";
import type { UserId } from "@louver/contracts/user/user";
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Tuple from "effect/Tuple";

/**
 * The user whose data this tab shows. Every client of the server names them with each request, so
 * that the server does nothing for them when somebody else has signed in from another tab. Without a
 * user, a request is for whoever is signed in.
 */
export const ShownUser = Context.Reference<Ref.Ref<Option.Option<UserId>>>(
  "@louver/dashboard/api/shown-user/ShownUser",
  { defaultValue: () => Ref.makeUnsafe(Option.none()) }
);

/** Keeps the user of this tab for all clients. */
export const shownUser = Option.none<UserId>().pipe(
  Ref.make,
  Layer.effect(ShownUser)
);

/** The header that names the user, or none. */
export const headersFor = (user: Option.Option<UserId>) =>
  user.pipe(
    Option.map((userId) =>
      Tuple.make<[string, string]>(expectedUserHeader, userId)
    ),
    Option.toArray
  );
