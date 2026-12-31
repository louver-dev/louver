import { describe, expect, it } from "@effect/vitest";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { everyVersion } from "#dashboard/api/known-items.ts";
import { answerState } from "#dashboard/projects/components/kept-current.ts";

const isWaiting = { waiting: true };
const first = AsyncResult.success({ version: "first" });
const loading = AsyncResult.waiting(first);
const forGone = AsyncResult.success({ version: everyVersion });
const error = "no answer";
const afterFirst = { previousSuccess: Option.some(first) };
const followsFirst = AsyncResult.success({ version: "first" });
const followsSecond = AsyncResult.success({ version: "second" });
const isLost = AsyncResult.waiting(followsSecond);
const isNew = AsyncResult.success({});

describe("the state of an answer", () => {
  it.each([
    ["loading", AsyncResult.initial(), followsFirst],
    ["loading", AsyncResult.initial(true), isLost],
    ["current", first, followsFirst],
    ["current", first, isNew],
    ["current", first, isLost],
    ["current", forGone, followsSecond],
    ["old", first, followsSecond],
    ["old", loading, followsFirst],
    ["old", loading, isLost],
    ["failed", AsyncResult.fail(error), followsFirst],
    ["failed", AsyncResult.fail(error, afterFirst), followsFirst],
    ["failed", AsyncResult.fail(error, afterFirst), isLost],
    ["retrying", AsyncResult.fail(error, isWaiting), followsFirst],
  ] as const)("is %s", (state, shown, newest) => {
    expect(answerState({ newest, shown })).toBe(state);
  });
});
