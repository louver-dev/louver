import { AuditRecordIdSchema } from "@louver/contracts/audit/event";
import {
  UserDataSchema,
  UserEntriesSchema,
} from "@louver/contracts/audit/user-data";
import { Forbidden } from "@louver/contracts/project/access";
import { UserIdSchema, UserNotFound } from "@louver/contracts/user/user";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { Authenticated } from "./authenticated.ts";

/** The calls that give people what Louver has about them. An owner can ask for everybody. `userData.load` gives everything but the audit log. If an owner asks for the data of somebody else, the audit log says so. `userData.entries` gives up to 1,000 entries of the audit log by the user or about them, the oldest first. For the next ones, pass `next` as `after`. */
export const UserDataRpcs = RpcGroup.make(
  Rpc.make("load", {
    error: Schema.Union([Forbidden, UserNotFound]),
    payload: { userId: UserIdSchema },
    success: UserDataSchema,
  }),
  Rpc.make("entries", {
    error: Schema.Union([Forbidden, UserNotFound]),
    payload: {
      after: Schema.optionalKey(AuditRecordIdSchema),
      userId: UserIdSchema,
    },
    success: UserEntriesSchema,
  })
)
  .prefix("userData.")
  .middleware(Authenticated);
