import type { EntityKey } from "@louver/contracts/key";
import type { Name } from "@louver/contracts/text";
import { customType, text, timestamp } from "drizzle-orm/pg-core";
import type * as Schema from "effect/Schema";

import { checkJson } from "#db/schema/json.ts";

export const json = <Value>(schema: Schema.ConstraintCodec<Value, Value>) =>
  customType<{ data: Value; driverData: unknown }>({
    codec: "json",
    dataType: () => "json",
    fromDriver: checkJson(schema),
    toDriver: checkJson(schema),
  })().notNull();

export const id = <Id extends string>() => text().$type<Id>().primaryKey();
export const createdAt = () => timestamp({ withTimezone: true }).notNull();
export const key = () => text().$type<EntityKey>().notNull();
export const name = () => text().$type<Name>().notNull();
