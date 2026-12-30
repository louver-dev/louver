import { describe, expect, it } from "@effect/vitest";
import * as Rec from "effect/Record";

import {
  LostSubject,
  changesToKeep,
  current,
  exploreDrafts,
  found,
  listOf,
  place,
  saveSwitchedOn,
  segmentPlace,
  whatIsLeft,
  writtenAfter,
} from "../../setup/draft-stories.ts";
import { bakery, lena } from "../../setup/kiosk.ts";

describe("the drafts of all flags and segments", () => {
  it("keep what the person changed until it is saved or thrown away, and are saved once at a time", () => {
    expect(exploreDrafts().states).toBeGreaterThan(1);
  });

  it.each([
    { missing: "subject", shelf: "flags" },
    { missing: "environment", shelf: "flags" },
    { missing: "subject", shelf: "segments" },
    { missing: "environment", shelf: "segments" },
  ] as const)(
    "of $shelf come back when their $missing was missing only on one list",
    ({ missing, shelf }) => {
      expect(whatIsLeft(shelf, listOf(shelf, missing))).toStrictEqual({
        isKept: false,
        isLost: true,
      });

      expect(
        whatIsLeft(shelf, listOf(shelf, missing), listOf(shelf))
      ).toStrictEqual({ isKept: true, isLost: false });
    }
  );

  it("of a flag come back when the server finds it again", () => {
    const missing = found([segmentPlace]);

    expect(whatIsLeft("flags", missing)).toStrictEqual({
      isKept: false,
      isLost: true,
    });

    expect(whatIsLeft("flags", missing, found([place]))).toStrictEqual({
      isKept: true,
      isLost: false,
    });
  });

  it("of a flag stay when the server did not look for it", () => {
    expect(whatIsLeft("flags", found([], [segmentPlace]))).toStrictEqual({
      isKept: true,
      isLost: false,
    });
  });

  it("of segments stay when a list of flags does not have them", () => {
    expect(whatIsLeft("segments", listOf("flags", "subject"))).toStrictEqual({
      isKept: true,
      isLost: false,
    });
  });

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
