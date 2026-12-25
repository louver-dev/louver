import type { InvalidFlag } from "@louver/contracts/invalid-input";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import { FlagForm } from "../flag-form.ts";
import type { FlagFormState } from "../flag-form.ts";

/** The texts for a change that did not happen. */
export const RefusalSchema = Schema.Literals([
  "createFlag.forbidden",
  "createFlag.invalid",
  "details.conflict",
  "form.unavailable",
]);

/** The text for an error that belongs to no field. */
export const refusalOf = (error: { readonly _tag: string }) =>
  Predicate.isTagged(error, "Forbidden")
    ? "createFlag.forbidden"
    : "form.unavailable";

/** The form with what the server found wrong beside its fields, and the text that says so. */
export const refuseForm = (
  form: FlagFormState,
  issues: InvalidFlag["issues"]
) => ({
  form: FlagForm.refuse(form, issues),
  refusal: Option.some<typeof RefusalSchema.Type>("createFlag.invalid"),
});
