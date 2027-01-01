import * as Arr from "effect/Array";
import * as HttpStatus from "effect/http/HttpStatus";
import { assert, describe, it } from "vite-plus/test";

import { cleanEvent } from "#worker/log/clean-event.ts";

const event = {
  environment: "production",
  level: "info" as const,
  service: "louver",
  timestamp: "2027-01-01T12:00:00.000Z",
};

const frame = (start: string, line: number) =>
  `
    at ${start} (index.js:${line}:1)`;

const frames = (start: string, count: number) =>
  Arr.join(
    Arr.makeBy(count, (line) => frame(start, line)),
    ""
  );

describe("the log entry of a request", () => {
  it("has one short stack, and only the messages of the causes", () => {
    const driver = {
      code: "SQLITE_BUSY",
      message: "busy",
      name: "Error",
      stack: `Error: busy${frames("run", 10)}`,
    };

    const reason = { cause: driver, message: "failed", name: "SqlError" };

    const { error } = cleanEvent({
      ...event,
      error: {
        cause: { reasons: [{ error: { cause: reason, reason } }] },
        message: "Failed query",
        name: "QueryError",
        stack: `QueryError: Failed query${frames("query", 10)}`,
      },
    });

    assert.deepStrictEqual(error, {
      causes: [
        { message: "failed", name: "SqlError" },
        { code: "SQLITE_BUSY", message: "busy", name: "Error" },
      ],
      message: "Failed query",
      name: "QueryError",
      stack: `QueryError: Failed query${frames("query", 5)}`,
    });
  });

  it("keeps the other errors, and causes without a name or a code", () => {
    const { error } = cleanEvent({
      ...event,
      error: {
        cause: { cause: { code: null, message: "late" }, message: "refused" },
        message: "first",
        name: "Error",
        suppressed: [{ code: "E2", message: "second", name: "TypeError" }],
      },
    });

    assert.deepStrictEqual(error?.causes, [
      { message: "refused", name: "Error" },
      { message: "late", name: "Error" },
      { code: "E2", message: "second", name: "TypeError" },
    ]);
  });

  it.each([
    { level: "info", status: "OK" as const },
    { level: "info", status: "NotFound" as const },
    { level: "warn", status: "Unauthorized" as const },
    { level: "error", status: "ServiceUnavailable" as const },
  ])("has the level $level with the status $status", ({ level, status }) => {
    const entry = { ...event, status: HttpStatus.fromLiteral(status) };

    assert.strictEqual(cleanEvent(entry).level, level);
  });

  it.each([
    { level: "info", rpcs: [{ outcome: "success" }] },
    { level: "info", rpcs: [{ failure: "Unauthorized" }] },
    {
      level: "warn",
      rpcs: [{ outcome: "success" }, { failure: "RevisionConflict" }],
    },
  ])("has the level $level with the calls $rpcs", ({ level, rpcs }) => {
    assert.strictEqual(cleanEvent({ ...event, rpcs }).level, level);
  });
});
