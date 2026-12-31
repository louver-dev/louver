import { NoFlagSchema } from "@louver/contracts/flag/by-key";
import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { NoSegmentSchema } from "@louver/contracts/segment/by-key";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";

import { unasked } from "#dashboard/api/known-items.ts";

import { GetFlag } from "./flags/get-flag.ts";
import { GetSegment } from "./segments/get-segment.ts";

/** What a project can have that has a page of its own. */
export const KindSchema = Schema.Literals(["flag", "segment"]);

const queries = { flag: GetFlag, segment: GetSegment };

/** Forgets what the tab knows about these keys. The page of each then asks the server before it shows something. */
export class ForgetItems extends Command.Service<ForgetItems>()(
  "projects/ForgetItems",
  {
    args: {
      keys: Schema.Array(EntityKeySchema),
      kind: KindSchema,
      projectId: ProjectIdSchema,
    },
    invalidates: ({ keys, kind, projectId }) =>
      Arr.map(keys, (key) => queries[kind].entry({ key, projectId })),
    writes: (_, { keys, kind, projectId }) =>
      Arr.map(keys, (key) =>
        kind === "flag"
          ? GetFlag.set(
              { key, projectId },
              NoFlagSchema.make({ version: unasked })
            )
          : GetSegment.set(
              { key, projectId },
              NoSegmentSchema.make({ version: unasked })
            )
      ),
  }
) {
  static readonly layer = this.toLayer(() => Effect.succeed(Component.noop));
}
