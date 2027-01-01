import { apply } from "@louver/core/change/apply";
import { changeFlag, deleteFlag } from "@louver/core/change/flag-steps";
import {
  changeSegment,
  deleteSegment,
} from "@louver/core/change/segment-steps";
import type { Person } from "@louver/core/change/step";
import { takePerson } from "@louver/core/change/step";
import { nothingSaved } from "@louver/core/saved";
import { describe, expect, it } from "vite-plus/test";

import {
  at,
  changeCheckout,
  checkout,
  editor,
  savedAfter,
  serveColor,
  turnOn,
} from "#test/setup/changes.ts";

const inTesters = {
  conditions: [{ negate: false, segment: "testers", type: "segment" }],
  id: "testers",
  serve: { type: "variant", variant: "off" },
} as const;

const turnOnAs = (role: "admin" | "viewer") =>
  apply(nothingSaved, turnOn(), { at, person: { id: "3", role } });

const wrongPersons: readonly {
  readonly person: Person;
  readonly problem: string;
}[] = [
  { person: { id: "", role: "admin" }, problem: "person.id is missing" },
  // @ts-expect-error Nobody knows who it is.
  { person: { role: "admin" }, problem: "person.id is missing" },
  // @ts-expect-error Nobody knows who it is.
  { problem: "person.id is missing" },
  // @ts-expect-error This role does not exist.
  { person: { id: "3", role: "owner" }, problem: "person.role is not viewer" },
];

describe(apply, () => {
  it("says who changed what, and raises the version", () => {
    const before = savedAfter(turnOn());

    const result = apply(
      before,
      {
        needs: "editor",
        next: (saved) =>
          serveColor("red").next(
            turnOn({ percent: 5 }).next(
              changeSegment("testers", (segment) => segment).next(saved)
            )
          ),
      },
      { at, person: editor }
    );

    expect(result?.change).toStrictEqual({
      at,
      by: "17",
      changed: [
        { how: "changed", key: "checkout", what: "flag" },
        { how: "added", key: "color", what: "flag" },
        { how: "added", key: "testers", what: "segment" },
      ],
    });

    expect(result?.next.version).toBe(2);

    expect(
      apply(before, deleteFlag(checkout), { at, person: editor })?.change
    ).toMatchObject({ changed: [{ how: "deleted", key: "checkout" }] });
  });

  it.each([turnOn(), deleteFlag("other"), deleteSegment("other")])(
    "changes nothing if everything is already like this",
    (same) => {
      const saved = savedAfter(turnOn());

      expect(apply(saved, same, { at, person: editor })).toBeUndefined();
    }
  );

  it("lets only an editor or an admin change flags", () => {
    expect(() => turnOnAs("viewer")).toThrow(
      'This change needs the role "editor"'
    );

    expect(turnOnAs("admin")?.next.version).toBe(1);
  });

  it.each(wrongPersons)("refuses the person $person", ({ person, problem }) => {
    expect(() =>
      apply(nothingSaved, turnOn(), { at, person: takePerson(person) })
    ).toThrow(problem);
  });

  it("keeps the saved flags as they are when an app changes the copy that it gets", () => {
    expect.hasAssertions();

    const saved = savedAfter(
      turnOn(),
      changeSegment("testers", (one) => one)
    );

    const before = structuredClone(saved);

    const steps = [
      changeFlag(checkout, (flag) =>
        Object.assign(flag, { name: "New checkout" })
      )("salt"),
      changeSegment("testers", (segment) =>
        Object.assign(segment, { name: "Everyone who tests" })
      ),
    ];

    for (const change of steps) {
      expect(apply(saved, change, { at, person: editor })).toBeDefined();
    }

    expect(saved).toStrictEqual(before);
  });

  it("refuses to delete a segment that a flag uses", () => {
    const using = changeCheckout({ rules: [inTesters] });

    expect(() =>
      savedAfter(
        changeSegment("testers", (segment) => segment),
        using,
        deleteSegment("testers")
      )
    ).toThrow(
      'flags.checkout.rules[0].conditions[0].segment segment "testers" does not exist'
    );
  });

  it("refuses another salt, because other users would get the value", () => {
    const other = changeCheckout({ salt: "other" });

    expect(() => savedAfter(turnOn(), other)).toThrow(
      "flags.checkout.salt cannot change"
    );
  });

  it("refuses new texts that are too long, but keeps old ones", () => {
    const long = "a".repeat(2001);
    const tags = Array.from({ length: 22 }, (_, index) => `${index}`);

    expect(() =>
      savedAfter(
        changeCheckout({
          description: long,
          name: "a".repeat(101),
          tags: [...tags, "b".repeat(51)],
        })
      )
    ).toThrow(
      expect.objectContaining({
        problems: [
          {
            at: "flags.checkout.name",
            problem: "has more than 100 characters",
          },
          {
            at: "flags.checkout.description",
            problem: "has more than 2000 characters",
          },
          { at: "flags.checkout.tags", problem: "has more than 20 tags" },
          {
            at: "flags.checkout.tags[22]",
            problem: "has more than 50 characters",
          },
        ],
      })
    );

    expect(() =>
      savedAfter(
        changeSegment("testers", (segment) => ({ ...segment, name: long }))
      )
    ).toThrow("segments.testers.name has more than 100 characters");

    const old = savedAfter(turnOn());

    const saved = {
      ...old,
      flags: Object.fromEntries(
        Object.entries(old.flags).map(([key, flag]) => [
          key,
          { ...flag, description: long, name: long, tags: [...tags, long] },
        ])
      ),
    };

    const withTags = (next: readonly string[]) =>
      apply(saved, changeCheckout({ tags: next }), { at, person: editor });

    expect(withTags([...tags.slice(1), long])).toBeDefined();

    expect(() => withTags([...tags, long, "new"])).toThrow(
      "flags.checkout.tags has more than 20 tags"
    );
  });
});
