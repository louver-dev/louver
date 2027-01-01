import * as Effect from "effect/Effect";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";

import { ServerErrorNews } from "./server-error-news.ts";

/** Says that the person asked for data again after an error. If the server has another error, they read its ID. Do not run it when the page tries again by itself. */
export const TellRetry = Command.make("TellRetry", {}, () =>
  Effect.flatMap(ServerErrorNews, ({ retry }) => retry).pipe(
    Effect.as(Component.noop)
  )
);
