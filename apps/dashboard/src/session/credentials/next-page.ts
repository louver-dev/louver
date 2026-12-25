import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as Option from "effect/Option";

/**
 * Gets the page ready that a person sees after the sign-in. The form stays until it is there. The
 * result is nothing then, and the address for a page load if the code of the page takes too long.
 */
export const NextPage = Context.Reference<Effect.Effect<Option.Option<string>>>(
  "@louver/dashboard/session/credentials/next-page/NextPage",
  {
    defaultValue: () => Effect.succeedNone,
  }
);
