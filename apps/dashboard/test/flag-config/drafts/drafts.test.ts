import { describe, expect, it } from "@effect/vitest";

import {
  current,
  draftsAfter,
  draftsAfterDelete,
  exploreDrafts,
  place,
  saveSwitchedOn,
  segmentDraftAfter,
  segmentPlace,
} from "../../setup/draft-stories.ts";

describe("the drafts of all flags", () => {
  it("keep what the person changed until it is saved or thrown away", () => {
    expect(exploreDrafts().states).toBeGreaterThan(1);
  });

  it.each([
    ["flag", { flagIds: [] }],
    ["environment", { environmentIds: [], flagIds: [place.flagId] }],
  ])("come back when their %s was missing only on one list", (_what, list) => {
    expect(draftsAfter([list])).toStrictEqual({ isKept: false, isLost: true });

    expect(draftsAfter([list, { flagIds: [place.flagId] }])).toStrictEqual({
      isKept: true,
      isLost: false,
    });
  });

  it.each(["flagId", "projectId"] as const)(
    "are gone for good after the person deleted what their %s names",
    (part) => {
      expect(draftsAfterDelete(place[part])).toStrictEqual({
        isKept: false,
        isLost: false,
      });
    }
  );

  it("of a segment are out of sight without their environment, and a list of flags does not touch them", () => {
    const { environmentId, projectId, segmentId } = segmentPlace;

    expect(
      segmentDraftAfter((messages) =>
        messages.ArrivedList({
          projectId,
          environmentIds: [],
          ids: [segmentId],
          shelf: "segments",
        })
      )
    ).toStrictEqual({ isKept: false, isLost: true });

    expect(
      segmentDraftAfter((messages) =>
        messages.ArrivedList({
          environmentIds: [environmentId],
          ids: [],
          shelf: "flags",
          projectId,
        })
      )
    ).toStrictEqual({ isKept: true, isLost: false });
  });

  it.each(["projectId", "segmentId"] as const)(
    "of a segment are gone for good after the person deleted what their %s names",
    (part) => {
      expect(
        segmentDraftAfter((messages) =>
          messages.LostSubject({ id: segmentPlace[part] })
        )
      ).toStrictEqual({ isKept: false, isLost: false });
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
