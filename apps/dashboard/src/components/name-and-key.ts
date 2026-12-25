import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const isKey: (key: string) => boolean = Schema.is(EntityKeySchema);

/** The rules for the name and the key of something new. Spread them into `Validation.make`. */
export const nameAndKeyRules = {
  key: { required: "keyMissing", rules: [[isKey, "keyInvalid"]] },
  name: {
    isEmpty: (name: string) => Str.isEmpty(Str.trim(name)),
    required: "nameMissing",
  },
} as const;

const decode = Schema.decodeOption(
  Schema.Struct({ key: EntityKeySchema, name: NameSchema })
);

/** The name without spaces around it and the key to send, or nothing if one of them breaks the rules. */
export const decodeNameAndKey = ({
  key,
  name,
}: {
  readonly key: string;
  readonly name: string;
}) => decode({ key, name: Str.trim(name) });
