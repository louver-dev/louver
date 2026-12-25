import { KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ProjectSchema } from "@louver/contracts/project/project";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { bakery, kiosk } from "../kiosk.ts";

export const projectCalls = RpcGroup.make(
  Rpc.make("projects.create", {
    error: Schema.Union([Forbidden, KeyTaken, Unauthorized]),
    payload: {
      ...Struct.pick(ProjectSchema.fields, ["key", "name"]),
      environments: Schema.Array(
        EnvironmentSchema.mapFields(Struct.pick(["key", "name"]))
      ),
    },
    success: ProjectSchema,
  }),
  Rpc.make("projects.list", {
    error: Unauthorized,
    success: Schema.Array(ProjectSchema),
  })
);

/** The projects that the user sees. `signedIn` gives the user of a request, or fails without a session. */
export const startProjects = Effect.fnUntraced(function* (
  start: readonly (typeof ProjectSchema.Type)[],
  signedIn: (
    cookies?: string
  ) => Effect.Effect<typeof UserSchema.Type, Unauthorized>
) {
  const projects = yield* Ref.make(start);

  return projectCalls.toLayer({
    "projects.create": Effect.fnUntraced(function* (
      { key, name },
      { headers }
    ) {
      yield* signedIn(headers["cookie"]);

      if (key === kiosk.key && name !== kiosk.name) {
        return yield* new KeyTaken();
      }

      const project = key === kiosk.key ? kiosk : { ...bakery, key, name };

      yield* Ref.update(projects, Arr.append(project));

      return project;
    }),
    "projects.list": (_payload, { headers }) =>
      Effect.andThen(signedIn(headers["cookie"]), Ref.get(projects)),
  });
});
