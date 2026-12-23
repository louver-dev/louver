import { assert, describe, it } from "@effect/vitest";
import { EmailSchema } from "@louver/contracts/user";
import { Effect, Schema } from "effect";

const decodeEmail = Schema.decodeEffect(EmailSchema);

describe(EmailSchema, () => {
  it.effect.prop(
    "is the same address in capitals and between spaces",
    { email: EmailSchema, spaces: Schema.Literals(["", " ", "\t", "\n"]) },
    ({ email, spaces }) =>
      Effect.gen(function* () {
        const typed = `${spaces}${email.toUpperCase()}${spaces}`;

        assert.strictEqual(yield* decodeEmail(typed), email);
      })
  );
});
