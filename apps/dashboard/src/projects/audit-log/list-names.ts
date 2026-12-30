import { ProjectFlagSchema } from "@louver/contracts/flag/flag";
import { ProjectIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

const errorOf = (tag: "environments.list" | "flags.list" | "segments.list") =>
  UiRpc.schemas({ group: ManagementRpcs, tag }).error;

const nameFields = ["id", "key", "name"] as const;

const named = <
  A extends {
    readonly id: string;
    readonly key: string;
    readonly name: string;
  },
>(
  things: readonly A[]
) => Arr.map(things, Struct.pick(nameFields));

/** The names and the keys of the environments, flags and segments of a project. */
export class ListNames extends Query.Service<ListNames>()(
  "audit-log/ListNames",
  {
    args: { projectId: ProjectIdSchema },
    error: Schema.Union([
      errorOf("environments.list"),
      errorOf("flags.list"),
      errorOf("segments.list"),
    ]),
    staleTime: "5 seconds",
    success: Schema.Struct({
      environments: Schema.Array(
        Schema.Struct(Struct.pick(EnvironmentSchema.fields, nameFields))
      ),
      flags: Schema.Array(
        Schema.Struct(Struct.pick(ProjectFlagSchema.fields, nameFields))
      ),
      segments: Schema.Array(
        Schema.Struct(Struct.pick(ProjectSegmentSchema.fields, nameFields))
      ),
    }),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) => (project) =>
        Effect.all(
          {
            environments: client["environments.list"](project).pipe(
              UiRpc.wrap,
              Effect.map(named)
            ),
            flags: client["flags.list"](project).pipe(
              UiRpc.wrap,
              Effect.map(named)
            ),
            segments: client["segments.list"](project).pipe(
              UiRpc.wrap,
              Effect.map(named)
            ),
          },
          { concurrency: "unbounded" }
        )
    )
  );
}
