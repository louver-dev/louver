import { describe, expect, it } from "@effect/vitest";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { production } from "../../setup/kiosk.ts";
import { missingFlag } from "../audit-log-logic.ts";

const names = { environments: [production], flags: [], segments: [] };

describe("a flag that no list has", () => {
  it("counts as deleted only after the names have loaded", () => {
    expect(missingFlag(() => AsyncResult.initial(true))).toBe("unknown");

    expect(
      missingFlag(() => AsyncResult.success(names, { waiting: true }))
    ).toBe("unknown");

    expect(missingFlag(() => AsyncResult.success(names))).toBe("gone");
  });
});
