import { fc, it } from "@fast-check/vitest";
import type { ErrorFields } from "@louver/core/describe-error";
import { describeError } from "@louver/core/describe-error";
import { describe, expect } from "vite-plus/test";

const user = "ada@example.com";

const ownMessageOf = (error: ErrorFields) =>
  error instanceof RangeError ? error.message : undefined;

const texts = fc.constantFrom(
  user,
  `Failed query\nparams: ${user}`,
  "Broken",
  `Broken\n    at ${user} (/app/load.ts:1:1)\n`,
  "",
  "Error"
);

const { errors } = fc.letrec((tie) => ({
  errors: fc
    .record({
      cause: fc.oneof(fc.constant(undefined), texts, tie("errors")),
      errors: fc.array(tie("errors"), { maxLength: 4 }),
      fields: fc.record(
        { code: texts, message: texts, name: texts, params: texts },
        { requiredKeys: [] }
      ),
      hasStack: fc.boolean(),
      message: texts,
    })
    .map(({ cause, fields, hasStack, message, ...more }) => {
      const error = new Error(message, { cause });
      const stack = hasStack ? { stack: error.stack } : {};

      return Object.assign(error, more, stack, fields);
    }),
}));

describe(describeError, () => {
  it.prop([errors])("never has data of a user", (broken) => {
    expect(describeError(broken, ownMessageOf, "Log it.")).not.toContain(user);
  });
});
