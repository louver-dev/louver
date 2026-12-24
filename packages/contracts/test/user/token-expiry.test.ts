import { assert, describe, it } from "@effect/vitest";
import {
  ExpirySchema,
  MaxTokenDaysSchema,
} from "@louver/contracts/user/token-expiry";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const expiryOf = Schema.decodeOption(ExpirySchema);

describe("token expiry", () => {
  it("a limit is a whole number of days from 1 to 9999", () => {
    const daysOf = Schema.decodeOption(MaxTokenDaysSchema);

    assert.deepStrictEqual(
      Arr.map(["1", "30", "9999"], (days) => daysOf(days)),
      Arr.map([1, 30, 9999], (days) => Option.some(days))
    );

    const refused = [
      "0",
      "-1",
      "10000",
      "30.5",
      " 30",
      "1e2",
      "0x1E",
      "1 year",
      "",
    ];

    assert.deepStrictEqual(
      Arr.filter(refused, (days) => Option.isSome(daysOf(days))),
      []
    );
  });

  it.effect.prop(
    "an expiry stays the same as JSON",
    { expiry: ExpirySchema },
    ({ expiry }) =>
      Effect.gen(function* () {
        const json = yield* Schema.encodeEffect(ExpirySchema)(expiry);

        assert.deepStrictEqual(expiryOf(json), Option.some(expiry));
      })
  );

  it("an expiry is a time that exists, in UTC", () => {
    const leapDay = DateTime.makeUnsafe("2028-02-29T10:00:00Z").pipe(
      DateTime.toDate,
      Option.some,
      Option.some
    );

    assert.deepStrictEqual(expiryOf("2028-02-29T10:00:00Z"), leapDay);

    assert.deepStrictEqual(expiryOf("2028-02-29T10:00:00.000Z"), leapDay);

    const refused = [
      "2029-02-29T10:00:00Z",
      "2029-03-01T24:00:00Z",
      "2029-03-01T10:00:00",
      "2029-03-01T10:00:00+02:00",
      "2029-03-01",
      "03/01/2029",
      "never",
      "",
    ];

    assert.deepStrictEqual(
      Arr.filter(refused, (time) => Option.isSome(expiryOf(time))),
      []
    );
  });
});
