import { assert, describe, it } from "@effect/vitest";
import * as Option from "effect/Option";

import { bakery, kiosk } from "../../setup/kiosk.ts";
import { afterReadOnly, without } from "../limits-logic.ts";

const both = { projects: [kiosk.id, bakery.id], readOnly: false } as const;

describe("a project that the user cannot see at the moment", () => {
  it("stays chosen when the user changes something else", () => {
    assert.deepStrictEqual(
      afterReadOnly(both, [kiosk]),
      Option.some({ ...both, readOnly: true })
    );
  });

  it("is not enough as the only one", () => {
    assert.isTrue(Option.isNone(without(kiosk.id, both, [kiosk])));
  });
});
