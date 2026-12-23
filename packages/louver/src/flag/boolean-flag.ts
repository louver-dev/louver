import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { Flags } from "@louver/server/flags";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** A new flag with the values `true` and `false`. */
export interface BooleanFlag {
  readonly projectId: ProjectId;
  readonly key: string;
  /** Set it to `true` to send the flag to browsers. Defaults to `false`. */
  readonly clientSide?: boolean;
  readonly description?: string;
  /** Defaults to the key. */
  readonly name?: string;
}

const decodeTexts = Schema.decodeEffect(
  Schema.Struct({
    description: DescriptionSchema,
    key: EntityKeySchema,
    name: NameSchema,
  })
);

/** Makes a function that creates a flag with the values `true` and `false`. */
export const makeCreateBooleanFlag = Effect.gen(function* () {
  const flags = yield* Flags;

  return Effect.fn("createBooleanFlag")(function* ({
    clientSide = false,
    description = "",
    key,
    name = key,
    projectId,
  }: BooleanFlag) {
    return yield* flags
      .create({
        ...(yield* decodeTexts({ description, key, name })),
        clientSide,
        projectId,
        defaultVariants: { off: "off", on: "on" },
        variants: [
          { id: "on", value: true },
          { id: "off", value: false },
        ],
      })
      .pipe(Effect.catchTag("InvalidFlag", Effect.die));
  });
});
