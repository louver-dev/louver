import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Str from "effect/String";

/** The names of the environments that a new project can start with. */
export const environmentNames = ["Development", "Staging", "Production"];

/** The environments that the person picked, each with its key, ready to send. */
export const environmentsNamed = (picked: readonly string[]) =>
  Arr.map(
    Arr.filter(environmentNames, (name) => Arr.contains(picked, name)),
    (name) => ({
      key: EntityKeySchema.make(Str.toLowerCase(name)),
      name: NameSchema.make(name),
    })
  );
