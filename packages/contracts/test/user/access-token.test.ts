import { assert, describe, it } from "@effect/vitest";
import { ExpirySchema } from "@louver/contracts/user/access-token";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const expiryOf = Schema.decodeOption(ExpirySchema);

describe("access token", () => {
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
