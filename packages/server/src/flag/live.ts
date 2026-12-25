import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectId } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { requireVisible } from "../project/access.ts";
import { watchChanges } from "../watch/watch-changes.ts";
import { flagOverviewReader } from "./overview.ts";

const { Changed, Snapshot } = LiveFlagsSchema.cases;

type Flags = readonly (typeof FlagOverviewSchema.Type)[];

const byId = (flags: Flags) =>
  new Map(Arr.map(flags, (flag) => [flag.id, flag]));

const changesBetween = (sent: Flags, latest: Flags) => {
  const before = byId(sent);
  const after = byId(latest);

  return Changed.make({
    deleted: Arr.filter([...before.keys()], (id) => !after.has(id)),
    flags: Arr.filter(
      latest,
      (flag) => !Equal.equals(before.get(flag.id), flag)
    ),
  });
};

/** Fails when the session of the caller is over. By default, the caller has no session that can end. */
export const CallerSession = Context.Reference<
  Effect.Effect<void, Unauthorized>
>("@louver/server/flag/live/CallerSession", {
  defaultValue: () => Effect.void,
});

export class LiveFlags extends Context.Service<
  LiveFlags,
  {
    /** Emits all flags of the project, and then what changes. Emits a `Changed` at least every 15 seconds, even if it is empty. Checks the session and the role of the caller before each element. Ends after 5 minutes. */
    readonly watch: (
      projectId: ProjectId
    ) => Stream.Stream<
      typeof LiveFlagsSchema.Type,
      ProjectNotFound | Unauthorized
    >;
  }
>()("@louver/server/flag/live/LiveFlags") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const overviews = yield* watchChanges({
        isSame: (left: Flags, right) => Equal.equals(left, right),
        read: yield* flagOverviewReader,
      });

      return LiveFlags.of({
        watch: (projectId) =>
          overviews(projectId).pipe(
            Stream.zipLatestWith(Stream.tick("15 seconds"), (flags) => flags),
            Stream.tap(() => Effect.flatten(CallerSession)),
            Stream.tap(() => requireVisible(projectId)),
            Stream.mapAccum(
              () => Option.none<Flags>(),
              (sent, flags) => [
                Option.some(flags),
                [
                  Option.match(sent, {
                    onNone: () => Snapshot.make({ flags }),
                    onSome: (before) => changesBetween(before, flags),
                  }),
                ],
              ]
            ),
            Stream.interruptWhen(Effect.sleep("5 minutes"))
          ),
      });
    })
  );
}
