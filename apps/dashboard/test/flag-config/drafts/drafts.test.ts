import { describe, expect, it } from "@effect/vitest";

import {
  ForgotDrafts,
  LostSubject,
  current,
  exploreDrafts,
  isKeptAfter,
  place,
  saveSwitchedOn,
  segmentPlace,
} from "#test/setup/draft-stories.ts";
import { bakery } from "#test/setup/kiosk.ts";

describe("the drafts of all flags and segments", () => {
  it("keep what the person changed until it is saved or thrown away, and are saved once at a time", () => {
    expect(exploreDrafts().states).toBeGreaterThan(1);
  });

  it.each([
    { id: place.flagId, shelf: "flags", what: "flag" },
    { id: place.projectId, shelf: "flags", what: "project" },
    { id: place.flagId, shelf: "forms", what: "flag" },
    { id: segmentPlace.segmentId, shelf: "segments", what: "segment" },
    { id: segmentPlace.projectId, shelf: "segments", what: "project" },
  ] as const)(
    "of $shelf are gone after the person deleted the $what",
    ({ id, shelf }) => {
      expect(isKeptAfter(shelf, LostSubject({ id }))).toBe(false);
    }
  );

  it.each(["flags", "forms"] as const)(
    "of %s are gone after the sign-out",
    (shelf) => {
      expect(isKeptAfter(shelf, ForgotDrafts({ href: "/sign-in" }))).toBe(
        false
      );
    }
  );

  it("stay when the person deletes another project", () => {
    expect(isKeptAfter("flags", LostSubject({ id: bakery.id }))).toBe(true);
  });

  it("save the changes on top of the revision that the person saw", () => {
    expect(saveSwitchedOn()).toStrictEqual([
      {
        ...place,
        config: { ...current.config, on: true },
        expectedRevision: current.revision,
      },
    ]);
  });
});
