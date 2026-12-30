import { VariantInUse } from "@louver/contracts/flag/flag";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type { FlagFormState } from "#dashboard/flags/flag-form.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const AdminsOnlySchema = Schema.Literals([
  "deleteFlag.adminsOnly",
  "details.adminsOnly",
]);

const isAdminsOnly = Schema.is(AdminsOnlySchema);

/** The texts for a change that did not happen. */
export const RefusalSchema = Schema.Literals([
  "createFlag.forbidden",
  "createFlag.invalid",
  ...AdminsOnlySchema.literals,
  "details.conflict",
  "form.unanswered",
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
  adminsOnly: typeof AdminsOnlySchema.Type
) => {
  if (!Predicate.isTagged(error, "Forbidden")) {
    return "form.unanswered";
  }

  return isForAdmins(error) ? adminsOnly : "createFlag.forbidden";
};

/** Says why a change did not happen, with the names of the environments that only admins can change. */
export const refusalText = (
  i18n: Translator,
  refusal: typeof RefusalSchema.Type,
  environments: readonly (typeof EnvironmentSchema.Type)[]
) => {
  if (!isAdminsOnly(refusal)) {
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

/** Why the server did not save the details of a flag. */
export const FlagProblem = UiSchema.TaggedEnum({
  Invalid: { issues: InvalidFlag.fields.issues },
  KeyTaken: {},
  Refused: { refusal: RefusalSchema },
  UsedVariants: { uses: VariantInUse.fields.uses },
});

/** What an error means for the form of a flag. */
export const flagProblemOf = (error: { readonly _tag: string }) => {
  if (Schema.is(InvalidFlag)(error)) {
    return FlagProblem.Invalid({ issues: error.issues });
  }

  if (Schema.is(VariantInUse)(error)) {
    return FlagProblem.UsedVariants({ uses: error.uses });
  }

  if (Predicate.isTagged(error, "KeyTaken")) {
    return FlagProblem.KeyTaken();
  }

  return FlagProblem.Refused({
    refusal: Predicate.isTagged(error, "RevisionConflict")
      ? "details.conflict"
      : refusalOf(error, "details.adminsOnly"),
  });
};

/** The form with what the server found wrong beside its fields, and the text for what belongs to no field. */
export const refuseForm = (
  form: FlagFormState,
  problem: typeof FlagProblem.Type
) =>
  FlagProblem.match(problem, {
    Invalid: ({ issues }) => ({
      form: FlagForm.refuse(form, issues),
      refusal: Option.some<typeof RefusalSchema.Type>("createFlag.invalid"),
    }),
    KeyTaken: () => ({
      form: FlagForm.refuseKey(form),
      refusal: Option.none(),
    }),
    Refused: ({ refusal }) => ({ form, refusal: Option.some(refusal) }),
    UsedVariants: () => ({ form, refusal: Option.none() }),
  });
