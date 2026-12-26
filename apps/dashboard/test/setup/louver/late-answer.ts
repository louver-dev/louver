import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import type * as Locator from "effect/ui/testing/Locator";
import type * as Play from "effect/ui/testing/Play";

import { ServerMood } from "./server-mood.ts";

const { role } = HtmlLocator;

/** Presses `confirm` in the open dialog, and closes the dialog before the server answers. With `isLost`, the request never gets there. */
export const closeEarly = Effect.fnUntraced(function* (
  app: Pick<Play.Play<unknown, unknown, unknown>, "click">,
  confirm: Locator.Locator,
  { isLost = false }: { readonly isLost?: boolean } = {}
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, isLost ? "fading" : "late");

  yield* app.click(confirm);

  yield* app.click(role("button", { name: "Cancel" }));

  yield* Ref.set(mood, "well");
});

/** Waits until the answer to `closeEarly` is there. */
export const lateAnswer = TestClock.adjust("11 seconds");
