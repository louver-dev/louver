import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** What happens when the user gets the "not found" page. The server answers with the status 404. */
export const MissingPage = Context.Reference<Effect.Effect<void>>(
  "@louver/dashboard/components/placeholder/missing-page/MissingPage",
  { defaultValue: () => Effect.void }
);

/** Reports that the page of the address does not exist, or not for this user. */
export const reportMissingPage = MissingPage.pipe(
  Effect.flatten,
  Layer.effectDiscard
);
