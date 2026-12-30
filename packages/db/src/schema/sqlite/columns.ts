import type { EntityKey } from "@louver/contracts/key";
import type { Name } from "@louver/contracts/text";
import { customType, integer, text } from "drizzle-orm/sqlite-core";
import * as Fn from "effect/Function";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { checkJson } from "#db/schema/json.ts";

export const json = <Value>(schema: Schema.ConstraintCodec<Value, Value>) =>
  customType<{ data: Value; driverData: unknown }>({
    codec: "text:json",
    dataType: () => "text",
    fromDriver: checkJson(schema),
    toDriver: Fn.flow(
      Schema.encodeResult(Schema.fromJsonString(schema)),
      Result.getOrThrow
    ),
  })().notNull();

export const id = <Id extends string>() => text().$type<Id>().primaryKey();
export const createdAt = () => integer({ mode: "timestamp_ms" }).notNull();
export const key = () => text().$type<EntityKey>().notNull();
export const name = () => text().$type<Name>().notNull();
