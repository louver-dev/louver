import { KeySchema } from "@louver/contracts/key";
import { UnwantedKeySchema } from "@louver/contracts/ruleset/key-places";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Validation from "effect/ui/Validation";

import { fieldProblem } from "#dashboard/components/form/field-problem.ts";
import { isBlank } from "#dashboard/components/form/written-text.ts";

const isKind = Schema.is(KeySchema);

const validation = Validation.make({
  key: { isEmpty: Str.isEmpty, required: "keyMissing" },
  kind: {
    isEmpty: isBlank,
    required: "kindWrong",
    rules: [[(kind: string) => isKind(Str.trim(kind)), "kindWrong"]],
  },
});

const problemOf = fieldProblem(Schema.Literals(["keyMissing", "kindWrong"]));

const { key, kind } = UnwantedKeySchema.fields;
const decode = Schema.decodeOption(Schema.Struct({ key, kind }));

export type KeyFormState = typeof validation.State.Type;

/** The key to search for, and its kind. */
export const KeyForm = {
  State: validation.State,
  change: validation.change,
  init: validation.init,
  /** What is wrong with a field, as soon as the person should see it. */
  problem: (form: KeyFormState, field: "key" | "kind") => {
    const { key: ofKey, kind: ofKind } = validation.validate(form).fields;

    return problemOf(field === "key" ? ofKey : ofKind);
  },
  submit: validation.submit,
  /** The key exactly as the person wrote it, because Louver can store a key with a space around it or of only a space, and its kind. */
  value: (form: KeyFormState) =>
    Option.flatMap(validation.validate(form).value, (written) =>
      decode({ key: written.key, kind: Str.trim(written.kind) })
    ),
};
