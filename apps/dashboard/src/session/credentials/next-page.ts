import * as Context from "effect/Context";
import * as Effect from "effect/Effect";

/** Gets the page ready that a person sees after the sign-in. The form stays until it is there. */
export const NextPage = Context.Reference<Effect.Effect<void>>(
  "@louver/dashboard/session/credentials/next-page/NextPage",
  { defaultValue: () => Effect.void }
);
