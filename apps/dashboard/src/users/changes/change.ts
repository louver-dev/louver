import { UserSchema } from "@louver/contracts/user/user";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as UiSchema from "effect/ui/UiSchema";

/** A user, as the questions and the news about them need it. */
export const PersonSchema = UserSchema.mapFields(
  Struct.pick(["email", "id", "name"])
);

const about = { person: PersonSchema };

/** Somebody whom an owner has just invited. */
export const InvitedSchema = Schema.Struct({
  isOwner: Schema.Boolean,
  person: PersonSchema,
});

/** What an owner can do with the account of a user. */
export const Change = UiSchema.TaggedEnum({
  GiveOwner: about,
  Remove: about,
  RemoveTwoFactor: about,
  TakeOwner: about,
});

/** Why the server did not make a change. */
export const ChangeProblemSchema = Schema.Literals([
  "forbidden",
  "gone",
  "lastOwner",
  "unavailable",
]);

/** The problem behind an error of the server. */
export const changeProblem = ({ _tag }: { readonly _tag: string }) =>
  Match.value(_tag).pipe(
    Match.withReturnType<typeof ChangeProblemSchema.Type>(),
    Match.when("Forbidden", () => "forbidden"),
    Match.when("LastOwner", () => "lastOwner"),
    Match.when("UserNotFound", () => "gone"),
    Match.orElse(() => "unavailable")
  );
