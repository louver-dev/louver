import { describe, expect, it } from "@effect/vitest";
import * as Rec from "effect/Record";

import {
  LostSubject,
  changesToKeep,
  current,
  exploreDrafts,
  found,
  loseFlag,
  place,
  saveSwitchedOn,
  segmentPlace,
  whatIsLeft,
  writtenAfter,
} from "#test/setup/draft-stories.ts";
import { bakery, lena } from "#test/setup/kiosk.ts";

describe("the drafts of all flags and segments", () => {
  it("keep what the person changed until it is saved or thrown away, and are saved once at a time", () => {
    expect(exploreDrafts().states).toBeGreaterThan(1);
  });

  it.each([
    { others: [segmentPlace], own: place, shelf: "flags" },
    { others: [place], own: segmentPlace, shelf: "segments" },
  ] as const)(
    "of $shelf come back when the server finds them again",
    ({ others, own, shelf }) => {
      expect(whatIsLeft(shelf, found(others))).toStrictEqual({
        isKept: false,
        isLost: true,
      });

      expect(whatIsLeft(shelf, found(others), found([own]))).toStrictEqual({
        isKept: true,
        isLost: false,
      });
    }
  );

  it.each([
    { others: [segmentPlace], shelf: "flags" },
    { others: [place], shelf: "segments" },
  ] as const)(
    "of $shelf stay when the server did not look for them",
    ({ others, shelf }) => {
      expect(whatIsLeft(shelf, found([], others))).toStrictEqual({
        isKept: true,
        isLost: false,
      });
    }
  );

  it.each([
    { id: place.flagId, shelf: "flags", what: "flag" },
    { id: place.projectId, shelf: "flags", what: "project" },
    { id: segmentPlace.segmentId, shelf: "segments", what: "segment" },
    { id: segmentPlace.projectId, shelf: "segments", what: "project" },
  ] as const)(
    "of $shelf are gone for good after the person deleted the $what",
    ({ id, shelf }) => {
      expect(whatIsLeft(shelf, LostSubject({ id }))).toStrictEqual({
        isKept: false,
        isLost: false,
      });
    }
  );

  it("stay when the person deletes another project", () => {
    expect(whatIsLeft("flags", LostSubject({ id: bakery.id }))).toStrictEqual({
      isKept: true,
      isLost: false,
    });
  });

  it.each(Rec.toEntries(changesToKeep))(
    "are in the browser as they are after %s",
    (_message, change) => {
      const { missing, written } = writtenAfter(change);

      expect(missing).not.toStrictEqual({});

      expect(written).toStrictEqual([{ drafts: missing, userId: lena.id }]);
    }
  );

  it("stay the same in the browser when the server says that their flag is gone", () => {
    expect(writtenAfter(loseFlag)).toStrictEqual({ missing: {}, written: [] });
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
