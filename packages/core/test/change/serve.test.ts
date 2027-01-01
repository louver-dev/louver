import { changeFlag } from "@louver/core/change/flag-steps";
import type { ServeOptions } from "@louver/core/change/serve";
import { serve } from "@louver/core/change/serve";
import { simpleFlags } from "@louver/core/definition";
import { describe, expect, it } from "vite-plus/test";

import {
  checkout,
  color,
  savedAfter,
  serveColor,
  servedTo,
  turnOn,
} from "#test/setup/changes.ts";

const withoutPlan = Object.fromEntries([["plan", undefined]]);

const fromJavaScript: readonly {
  readonly options: ServeOptions;
  readonly problem: string;
}[] = [
  // @ts-expect-error The name of the option is wrong.
  { options: { percentage: 5 }, problem: 'options has "percentage"' },
  {
    options: Object.defineProperty({}, "percent", { value: 0 }),
    problem: "options is not a plain object",
  },
  // @ts-expect-error This is a text and not a list.
  { options: { users: "ada" }, problem: "users is not a list" },
  // @ts-expect-error This is a text and not an object.
  { options: { where: "pro" }, problem: "where[0] is not an object" },
  // @ts-expect-error An attribute that is `undefined` says nothing about the group.
  { options: { where: withoutPlan }, problem: "values[0]" },
  // @ts-expect-error This is a text and not `false`.
  { options: { replace: "false" }, problem: "replace is not true or false" },
  // @ts-expect-error This is a text and not a number.
  { options: { percent: "20" }, problem: "percent is not a number" },
  {
    // @ts-expect-error This is a percentage and not an object.
    options: 0,
    problem:
      "options is not a plain object. Use an object with where, percent, users or replace",
  },
  // @ts-expect-error This is a list and not an object.
  { options: [], problem: "options is not a plain object" },
  // @ts-expect-error This is nothing, for example because a setting is missing.
  { options: null, problem: "options is not a plain object" },
];

describe(serve, () => {
  it("serves to everyone without options, and only to the named users with `users`", () => {
    const ada = { key: "ada" };
    const ben = { key: "ben" };
    const everyone = savedAfter(serveColor("red"));
    const onlyAda = savedAfter(serveColor("red", { users: ["ada"] }));

    expect(servedTo(everyone, color, ben)).toBe("red");

    expect(servedTo(onlyAda, color, ada)).toBe("red");

    expect(servedTo(onlyAda, color, ben)).toBe("grey");
  });

  it("gives everyone else `false` if `true` is the default, and the default if somebody serves `false`", () => {
    const beta = simpleFlags.boolean("beta", { default: true });

    const step = (value: boolean) =>
      serve(beta, { options: { users: ["ada"] }, salt: "beta", value });

    const on = savedAfter(step(true));
    const off = savedAfter(step(false));

    expect(servedTo(on, beta, { key: "ben" })).toBe(false);

    expect(servedTo(off, beta, { key: "ada" })).toBe(false);

    expect(servedTo(off, beta, { key: "ben" })).toBe(true);
  });

  it("gives everyone the value of the others when somebody turns the flag off", () => {
    const beta = simpleFlags.boolean("beta", { default: true });
    const step = serve(beta, { options: {}, salt: "beta", value: false });

    const turnOff = changeFlag(beta, "beta", (flag) => ({
      ...flag,
      on: false,
    }));

    expect(servedTo(savedAfter(step, turnOff), beta, { key: "ada" })).toBe(
      true
    );
  });

  it("serves only to the group and the named users, after everyone had the value", () => {
    const saved = savedAfter(
      turnOn(),
      turnOn({ users: ["ada"], where: { plan: "pro" } })
    );

    const users = [{ key: "ada" }, { key: "ben", plan: "pro" }, { key: "cem" }];

    expect(users.map((user) => servedTo(saved, checkout, user))).toStrictEqual([
      true,
      true,
      false,
    ]);
  });

  it("serves to nobody if the list of users is empty", () => {
    const saved = savedAfter(turnOn(), turnOn({ users: [] }));

    expect(servedTo(saved, checkout, { key: "ada" })).toBe(false);
  });

  it("replaces the call before it", () => {
    const saved = savedAfter(
      turnOn({ users: ["ada"], where: { plan: "pro" } }),
      turnOn({ percent: 0 })
    );

    expect(servedTo(saved, checkout, { key: "ada", plan: "pro" })).toBe(false);
  });

  it.each<{ readonly options: ServeOptions; readonly problem: string }>([
    { options: { percent: 101 }, problem: "percent is not a number" },
    { options: { percent: -1 }, problem: "percent is not a number" },
    { options: { percent: Number.NaN }, problem: "percent is not a number" },
    { options: { percent: 0.0001 }, problem: "percent is too close to 0" },
    { options: { percent: 99.9999 }, problem: "percent is too close to 0" },
    { options: { where: [] }, problem: "where is an empty list" },
    { options: { where: {} }, problem: "where[0] has no attribute" },
    {
      options: { where: [{ plan: "pro" }, { plan: [] }] },
      problem: "where[1] has an empty list",
    },
    {
      options: { where: { key: "ada" } },
      problem: "where[0] has the key of a user",
    },
    {
      options: { users: [""] },
      problem: "flags.checkout.targets[0].keys[0] is not a text",
    },
  ])("refuses $options", ({ options, problem }) => {
    expect(() => savedAfter(turnOn(options))).toThrow(problem);
  });

  it.each(fromJavaScript)("refuses $options", ({ options, problem }) => {
    expect(() => savedAfter(turnOn(options))).toThrow(problem);
  });

  it("refuses a setting that is undefined, because it would change who gets the value", () => {
    const unset = Object.fromEntries([["percent", undefined]]);

    expect(() => savedAfter(turnOn(unset))).toThrow("percent is undefined");
  });

  it("accepts the hidden mark of a module that a compiler made", () => {
    const settings = Object.defineProperty({ percent: 0 }, "__esModule", {
      value: true,
    });

    const saved = savedAfter(turnOn(settings));

    expect(servedTo(saved, checkout, { key: "ada" })).toBe(false);
  });

  it("reads each option once, so that it uses the value that it checked", () => {
    const reads: string[] = [];

    const step = turnOn({
      get percent() {
        reads.push("percent");

        return 20;
      },
    });

    savedAfter(step);

    expect(reads).toStrictEqual(["percent"]);
  });

  it("refuses a value that the app would not get", () => {
    const size = {
      ...color,
      parse: simpleFlags.oneOf("size", { default: "s", values: ["s", "m"] })
        .parse,
    };

    const step = serve(size, { options: {}, salt: "size", value: "l" });

    expect(() => savedAfter(step)).toThrow(
      "value is not a value that the flag accepts"
    );
  });

  it("gives everyone else the default value if the flag does not accept `false`", () => {
    const mode = simpleFlags.oneOf("mode", {
      default: "auto",
      values: ["auto", true],
    });

    const step = serve(mode, {
      options: { users: ["ada"] },
      salt: "mode",
      value: true,
    });

    const saved = savedAfter(step);

    expect(servedTo(saved, mode, { key: "ada" })).toBe(true);

    expect(servedTo(saved, mode, { key: "ben" })).toBe("auto");

    expect(saved.flags["mode"]?.variants).toStrictEqual([
      { id: "auto", value: "auto" },
      { id: "on", value: true },
    ]);
  });

  it("refuses to turn a flag on that has no value for everyone else", () => {
    const always = simpleFlags.oneOf("always", {
      default: true,
      values: [true],
    });

    const step = serve(always, { options: {}, salt: "always", value: true });

    expect(() => savedAfter(step)).toThrow(
      "value is true, so everyone else gets false, but the flag does not accept false"
    );
  });
});
