import { assert, describe, it } from "@effect/vitest";
import * as Option from "effect/Option";

import { LimitsForm } from "#dashboard/assistants/limits/limits-form.ts";
import { afterReadOnly, without } from "#test/assistants/limits-logic.ts";
import { bakery, kiosk } from "#test/setup/kiosk.ts";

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

describe("the limits in a form", () => {
  it("are the same if somebody picks a project again, which is then the last", () => {
    const form = LimitsForm.edit({
      projects: [bakery.id, kiosk.id],
      readOnly: false,
    });

    assert.isTrue(LimitsForm.holds(form, both));
  });
});
