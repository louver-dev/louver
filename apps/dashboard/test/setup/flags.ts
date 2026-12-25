import {
  FlagDetailsSchema,
  ProjectFlagSchema,
} from "@louver/contracts/flag/flag";
import { FlagIdSchema } from "@louver/contracts/id";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";

const { key, projectId } = ProjectFlagSchema.fields;

/** The key that another flag of the project has. */
export const takenKey = EntityKeySchema.make("new-checkout");

export const flagCalls = RpcGroup.make(
  Rpc.make("flags.create", {
    error: KeyTaken,
    payload: { ...FlagDetailsSchema.fields, key, projectId },
    success: ProjectFlagSchema,
  })
);

export const flagHandlers = flagCalls.toLayer({
  "flags.create": Effect.fnUntraced(function* (flag) {
    return flag.key === takenKey
      ? yield* new KeyTaken()
      : {
          ...flag,
          createdAt: yield* DateTime.nowAsDate,
          id: FlagIdSchema.make("019c0000-0000-7000-8000-000000000101"),
          revision: 1,
        };
  }),
});
