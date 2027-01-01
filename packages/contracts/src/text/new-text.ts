import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import type { EntityKey } from "#contracts/key.ts";

import { DescriptionSchema, NameSchema } from "./text.ts";

export const maxNameLength = 100;

export const maxDescriptionLength = 2000;

/** The name that people see: 1 to 100 characters. */
export const NewNameSchema = NameSchema.check(
  Schema.isMaxLength(maxNameLength)
);

/** A text about a flag or a segment. It can be empty, and it has at most 2,000 characters. */
export const NewDescriptionSchema = DescriptionSchema.check(
  Schema.isMaxLength(maxDescriptionLength)
);

/** The name of something that has only a key: the key, cut to the length of a name. */
export const nameFromKey = (key: EntityKey) =>
  NewNameSchema.make(Str.takeLeft(key, maxNameLength));
