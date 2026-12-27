import { assert, describe, it } from "@effect/vitest";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const decodeEmail = Schema.decodeEffect(EmailSchema);

describe(EmailSchema, () => {
  it.effect.prop(
    "is the same address in capitals and between spaces",
    { email: EmailSchema, spaces: Schema.Literals(["", " ", "\t", "\n"]) },
    ({ email, spaces }) =>
      Effect.gen(function* () {
        const typed = `${spaces}${Str.toUpperCase(email)}${spaces}`;
        const normalized = yield* decodeEmail(typed);

        assert.strictEqual(normalized, email);
      })
  );
});
