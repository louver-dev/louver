import { Forbidden } from "@louver/contracts/project/access";
import {
  KeyDeletionSchema,
  PlacesChanged,
  PlacesSchema,
  UnwantedKeySchema,
} from "@louver/contracts/ruleset/key-places";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { Authenticated } from "./authenticated.ts";

/** The calls that search for a key that apps send in the context, such as the ID of a person, and delete it from all projects. They need an owner. */
export const ContextKeyRpcs = RpcGroup.make(
  Rpc.make("search", {
    error: Schema.Union([Forbidden, PlacesChanged]),
    payload: UnwantedKeySchema,
    success: PlacesSchema,
  }),
  Rpc.make("delete", {
    error: Schema.Union([Forbidden, PlacesChanged]),
    payload: {
      ...UnwantedKeySchema.fields,
      state: PlacesSchema.fields.state,
    },
    success: KeyDeletionSchema,
  })
)
  .prefix("contextKeys.")
  .middleware(Authenticated);
