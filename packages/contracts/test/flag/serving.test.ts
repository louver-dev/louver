import { describe, expect, it } from "@effect/vitest";
import { evaluate } from "@louver/core/evaluate";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { servingIn } from "#contracts/flag/serving.ts";
import { EnvironmentIdSchema } from "#contracts/id.ts";
import { flagOf, kioskIds, serves } from "#test/setup/overview.ts";

const { environment: production } = kioskIds;

const elsewhere = EnvironmentIdSchema.make(
  "019c0000-0000-7000-8000-000000000202"
);

const variants = [
  { id: "off", value: "#888" },
  { id: "on", value: "#0f0" },
  { id: "blue", value: "#00f" },
] as const;

const half = {
  kind: "user",
  split: [
    { variant: "on", weight: 50_000 },
    { variant: "off", weight: 50_000 },
  ],
  type: "rollout",
} as const;

const allOf = ({ kind, variant }: { kind: string; variant: string }) =>
  ({ kind, split: [{ variant, weight: 100_000 }], type: "rollout" }) as const;

const colors = {
  defaultVariants: { off: "gray", on: "blue" },
  variants: [
    { id: "gray", value: "#888" },
    { id: "blue", value: "#00f" },
    { id: "red", value: "#f00" },
  ],
} as const;

describe("the state of a flag", () => {
  it.effect.prop(
    "says for everyone only when everybody gets the same",
    {
      environment: Schema.Struct({
        kind: Schema.Literals(["organization", "user"]),
        offVariant: Schema.Literals(["off", "on", "blue"]),
        on: Schema.Boolean,
        share: Schema.Literals([0, 50_000, 100_000]),
      }),
      organization: Schema.Option(Schema.Literals(["ann", "bob", "cem"])),
      user: Schema.Literals(["ann", "bob", "cem", "dan"]),
    },
    ({ environment: { kind, offVariant, on, share }, organization, user }) =>
      Effect.sync(() => {
        const fallthrough = {
          kind,
          split: [
            { variant: "on", weight: share },
            { variant: "off", weight: 100_000 - share },
          ],
          type: "rollout" as const,
        };

        const { shares, state } = servingIn(
          flagOf(1, {
            environments: [serves({ fallthrough, offVariant, on })],
            variants,
          }),
          production
        );

        const answer = evaluate(
          {
            flags: {
              flag: {
                clientSide: true,
                rules: [],
                salt: "salt",
                targets: [],
                fallthrough,
                offVariant,
                on,
                variants,
              },
            },
            segments: {},
            version: 1,
          },
          "flag",
          {
            user: { key: user },
            ...Option.match(organization, {
              onNone: () => ({}),
              onSome: (key) => ({ organization: { key } }),
            }),
          }
        );

        const variant =
          answer.type === "served" ? answer.variant : answer.error;

        expect(state === "partial" || variant === shares[0]?.variant).toBe(
          true
        );

        expect(state === "off").toBe(
          state !== "partial" && variant === offVariant
        );
      }),
    { arbitrary: { runs: 500 } }
  );

  it.each([
    { environments: [], state: "new" },
    { environments: [serves({ revision: 0 })], state: "new" },
    { environments: [serves({ environmentId: elsewhere })], state: "new" },
    { environments: [serves({ on: false, rules: 1 })], state: "off" },
    {
      environments: [
        serves({ fallthrough: { type: "variant", variant: "off" } }),
      ],
      state: "off",
    },
    { environments: [serves()], state: "on" },
    { environments: [serves({ fallthrough: half })], state: "partial" },
    {
      environments: [
        serves({ fallthrough: allOf({ kind: "organization", variant: "on" }) }),
      ],
      state: "partial",
    },
    {
      environments: [
        serves({
          fallthrough: allOf({ kind: "organization", variant: "off" }),
        }),
      ],
      state: "off",
    },
    {
      environments: [
        serves({ fallthrough: allOf({ kind: "user", variant: "on" }) }),
      ],
      state: "on",
    },
    { environments: [serves({ rules: 1 })], state: "partial" },
    { environments: [serves({ targets: 1 })], state: "partial" },
  ])("is $state for $environments", ({ environments, state }) => {
    expect(servingIn(flagOf(1, { environments }), production).state).toBe(
      state
    );
  });

  it("puts the variant for an off flag last, and leaves out what nobody gets", () => {
    const flag = flagOf(1, {
      ...colors,
      environments: [
        serves({
          fallthrough: {
            kind: "user",
            split: [
              { variant: "gray", weight: 90_000 },
              { variant: "blue", weight: 0 },
              { variant: "red", weight: 10_000 },
            ],
            type: "rollout",
          },
          offVariant: "gray",
        }),
      ],
    });

    expect(servingIn(flag, production).shares).toStrictEqual([
      { share: 0.1, tone: "sky", variant: "red" },
      { share: 0.9, tone: "stone", variant: "gray" },
    ]);
  });
});
