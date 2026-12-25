import type { InvalidFlag } from "@louver/contracts/invalid-input";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import type { Translator } from "../../texts/i18n.ts";
import { FlagForm } from "../flag-form.ts";
import type { FlagFormState } from "../flag-form.ts";

/** The texts for a change that did not happen. */
export const RefusalSchema = Schema.Literals([
  "createFlag.forbidden",
  "createFlag.invalid",
  "deleteFlag.adminsOnly",
  "details.adminsOnly",
  "details.conflict",
  "form.unavailable",
]);

const isForAdmins = Schema.is(
  Schema.Struct({ needs: Schema.Literals(["admin", "owner"]) })
);

/**
 * The text for an error that belongs to no field. `adminsOnly` is the one for an editor who changes
 * something in an environment that only admins can change.
 */
export const refusalOf = (
  error: { readonly _tag: string },
  adminsOnly: "deleteFlag.adminsOnly" | "details.adminsOnly"
) => {
  if (!Predicate.isTagged(error, "Forbidden")) {
    return "form.unavailable";
  }

  return isForAdmins(error) ? adminsOnly : "createFlag.forbidden";
};

/** Says why a change did not happen, with the names of the environments that only admins can change. */
export const refusalText = (
  i18n: Translator,
  refusal: typeof RefusalSchema.Type,
  environments: readonly (typeof EnvironmentSchema.Type)[]
) => {
  if (refusal !== "deleteFlag.adminsOnly" && refusal !== "details.adminsOnly") {
    return i18n.text(refusal);
  }

  const names = Arr.map(
    Arr.filter(environments, ({ adminsOnly }) => adminsOnly),
    ({ name }) => name
  );

  return i18n.text(refusal, {
    environments: Arr.isReadonlyArrayNonEmpty(names)
      ? i18n.list(names)
      : i18n.text("details.anEnvironment"),
  });
};

/** The form with what the server found wrong beside its fields, and the text that says so. */
export const refuseForm = (
  form: FlagFormState,
  issues: InvalidFlag["issues"]
) => ({
  form: FlagForm.refuse(form, issues),
  refusal: Option.some<typeof RefusalSchema.Type>("createFlag.invalid"),
});
