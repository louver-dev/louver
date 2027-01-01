import type { ErrorFields } from "@louver/core/describe-error";
import { describeError } from "@louver/core/describe-error";
import { describe, expect, it } from "vite-plus/test";

const user = "ada@example.com";
const advice = "Log it.";

const hint = `The message is missing here, because it can contain data of users. ${advice}`;

const ownMessageOf = (error: ErrorFields) =>
  error instanceof RangeError ? error.message : undefined;

const describeIt = (error: ErrorFields) =>
  describeError(error, ownMessageOf, advice);

describe(describeError, () => {
  it("has the name, the code and the places in the code", () => {
    const error = Object.assign(new TypeError(user), { code: 23_505 });

    const [first, place, ...others] = describeIt(error).split("\n");

    expect(first).toBe("TypeError with the code 23505");
    expect(place).toMatch(/^ {4}at [^ ]*describe-error\.test\.ts:\d+:\d+$/u);
    expect(others.at(-1)).toBe(hint);
  });

  it("has the message of Louver, and the causes", () => {
    const cause = { name: "QueryFailed", cause: user };

    expect(describeIt(new RangeError("`load` failed", { cause }))).toBe(
      `\`load\` failed\nCaused by QueryFailed\nCaused by something that is not an error\n${hint}`
    );

    expect(describeIt(new RangeError("`load` failed"))).toBe("`load` failed");
  });

  it("has the error in a `Cause` of Effect, and names that look like a path", () => {
    const driver = { code: "ERR_SQLITE_ERROR", name: "Error" };

    const cause = {
      "~effect/Cause": "~effect/Cause",
      reasons: [{ error: { cause: driver, name: "app/SqlError" } }],
    };

    const error = { cause, name: `Query of ${user}` };

    expect(describeIt(error)).toBe(
      `an error with an unusual name\nCaused by app/SqlError\nCaused by Error with the code ERR_SQLITE_ERROR\n${hint}`
    );
  });

  it("has an error that has its own `reasons`", () => {
    const denied = { name: "Denied", reasons: [{ user }] };

    expect(describeIt(new RangeError("`load` failed", { cause: denied }))).toBe(
      `\`load\` failed\nCaused by Denied\n${hint}`
    );
  });

  it("has the name of the class if the error has no name of its own", () => {
    const error = Object.assign(new TypeError(user), { name: "Error" });

    const unnamed = new (class extends Error {})(user);

    expect(describeIt(error)).toMatch(/^TypeError\n/u);
    expect(describeIt(unnamed)).toMatch(/^Error\n/u);
  });

  it("has the place of a function, but not its name", () => {
    const key = `Ada (${user})`;
    const names = { [key]: () => new Error("Error") };

    const [name, place] = describeIt(names[key]()).split("\n");

    expect(name).toBe("Error");
    expect(place).toMatch(/^ {4}at [^ ]*describe-error\.test\.ts:\d+:\d+$/u);
  });

  it("stays fast for errors with many causes that have the same causes", () => {
    let reads = 0;
    const errors: ErrorFields[] = [];

    const broken = {
      get errors() {
        reads += 1;

        return errors;
      },
      name: "Broken",
    };

    errors.push(...Array.from({ length: 100 }, () => broken));

    expect(describeIt(broken)).toContain("Caused by Broken");
    expect(reads).toBeLessThan(10);
  });

  it("ends for an error that causes itself, or that nobody can read", () => {
    const circle = new Error(user);

    circle.cause = circle;

    const locked = new Proxy(new Error(user), {
      get: () => {
        throw new Error(user);
      },
    });

    expect(describeIt(circle).match(/Caused by/gu)).toHaveLength(5);

    expect(describeIt(locked)).toBe(
      "An error that Louver cannot read. Log it."
    );
  });
});
