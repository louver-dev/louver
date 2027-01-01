import { assert, describe, it } from "vite-plus/test";

import { idsIn } from "#worker/rpc/ids-in.ts";

const projectId = "01a2d1c9-3ca1-73a0-9085-27e65315d919";
const userId = "first-owner";

describe("what a call is about", () => {
  it.each([
    { ids: {}, payload: "ada" },
    {
      ids: { projectId, userId },
      payload: { projectId, userId, role: "admin" },
    },
    {
      ids: { projectId },
      payload: { purpose: { projectId }, search: "ada" },
    },
    { ids: {}, payload: { userId: "ada@example.com" } },
  ])("has only the ids in $payload", ({ ids, payload }) => {
    assert.deepStrictEqual(idsIn(payload), ids);
  });
});
