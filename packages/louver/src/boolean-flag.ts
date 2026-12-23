import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { Flags } from "@louver/server/flags";
import { Effect } from "effect";

export interface BooleanFlag {
  readonly projectId: ProjectId;
  readonly key: string;
  /** Without it, browsers never get the flag. */
  readonly clientSide?: boolean;
  readonly description?: string;
  /** Without it, the key is the name. */
  readonly name?: string;
}

export const makeCreateBooleanFlag = Effect.gen(function* () {
  const flags = yield* Flags;

  return Effect.fn("createBooleanFlag")(
    ({
      clientSide = false,
      description = "",
      key,
      name = key,
      projectId,
    }: BooleanFlag) =>
      flags.create({
        clientSide,
        projectId,
        defaultVariants: { off: "off", on: "on" },
        description: DescriptionSchema.make(description),
        key: EntityKeySchema.make(key),
        name: NameSchema.make(name),
        variants: [
          { id: "on", value: true },
          { id: "off", value: false },
        ],
      })
  );
});
