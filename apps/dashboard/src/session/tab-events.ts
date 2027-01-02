import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { ServerErrorSchema } from "#dashboard/api/server-error-news.ts";

/**
 * What a change did, also when the person had left its page by then.
 *
 * - `Deleted`: an environment is gone, with everything in it.
 * - `HiddenProject`: the person wanted to delete or to leave a project, and the server does not show it to
 *   them any more. It can still exist.
 * - `LeftProject`: the person deleted a project, or gave up their role in it.
 * - `RemovedName`: the name of a removed user is out of the audit log.
 * - `Unseen`: the person left before they saw a secret, which nobody can read again. `isKept` says
 *   that the thing with the secret still exists. A `link` and `backupCodes` have no name.
 * - `Unsaved`: a change failed or got no answer, and nothing on the page can say so any more, because
 *   the person left the page or closed the dialog.
 */
export const TabEvent = UiSchema.TaggedEnum({
  Deleted: { id: EnvironmentIdSchema },
  HiddenProject: { id: ProjectIdSchema },
  LeftProject: { id: ProjectIdSchema },
  RemovedName: { userId: UserIdSchema },
  Unseen: {
    isKept: Schema.Boolean,
    name: Schema.String,
    thing: Schema.Literals(["backupCodes", "link", "sdkKey", "token"]),
  },
  Unsaved: {},
});

/** The events that the person has to read about. */
export const MissedSchema = Schema.Union([
  TabEvent.cases.Unsaved,
  TabEvent.cases.Unseen,
]);

/** What a message in the corner of the window can say. */
export const NewsSchema = Schema.Union([MissedSchema, ServerErrorSchema]);

/** Brings what a change did to the parts of the tab that stay when a page closes. Without `tabEvents`, nobody hears it. */
export const TabEvents = Context.Reference<{
  readonly all: Stream.Stream<typeof TabEvent.Type>;
  readonly tell: (event: typeof TabEvent.Type) => Effect.Effect<void>;
}>("@louver/dashboard/session/tab-events/TabEvents", {
  defaultValue: () => ({ all: Stream.empty, tell: () => Effect.void }),
});

/** One channel for the whole tab. */
export const tabEvents = Layer.effect(
  TabEvents,
  PubSub.unbounded<typeof TabEvent.Type>().pipe(
    Effect.map((events) => ({
      all: Stream.fromPubSub(events),
      tell: (event) => events.pipe(PubSub.publish(event), Effect.asVoid),
    }))
  )
);

/** Sends a message for each event of the tab of one kind: `hearTab(TabEvent.guards.Deleted, ...)`. */
export const hearTab = <E extends typeof TabEvent.Type, M>(
  isWanted: (event: typeof TabEvent.Type) => event is E,
  message: (event: E) => M
) =>
  Subscription.make(
    "HearTab",
    Effect.map(TabEvents, ({ all }) =>
      Stream.filter(all, isWanted).pipe(Stream.map(message))
    ).pipe(Stream.unwrap)
  );
