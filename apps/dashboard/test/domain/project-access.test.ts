import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";

import {
  AccessNews,
  accessOf,
  hearAccess,
} from "#dashboard/domain/project-access.ts";
import { kiosk } from "#test/setup/kiosk.ts";

const { ArrivedProjects, MissedProject, RefusedProject } = AccessNews.cases;

const projectId = kiosk.id;

const after = (...news: readonly (typeof AccessNews.Type)[]) =>
  accessOf(
    Arr.reduce(news, {}, (known, next) => hearAccess(known, next)),
    projectId
  );

const refusedAt = (at: number) => RefusedProject.make({ at, projectId });

const listedAt = (at: number) =>
  ArrivedProjects.make({ at, projectIds: [projectId] });

describe(hearAccess, () => {
  it("closes a refused project until a newer answer has it", () => {
    const older = after(refusedAt(5), listedAt(4));
    const newer = after(refusedAt(5), listedAt(5));

    expect([older.isClosed, newer.isClosed]).toStrictEqual([true, false]);
  });

  it("keeps it closed when an answer does not have it", () => {
    const known = after(
      refusedAt(5),
      ArrivedProjects.make({ at: 6, projectIds: [] }),
      MissedProject.make({ projectId })
    );

    expect(known.isClosed).toBe(true);
  });

  it("waits for the person after two refusals within a minute", () => {
    const known = after(refusedAt(5), listedAt(6), refusedAt(7), listedAt(8));

    expect(known.isStopped).toBe(true);
  });

  it("opens it by itself when the person could not see it meanwhile", () => {
    const known = after(
      refusedAt(5),
      listedAt(6),
      refusedAt(7),
      listedAt(8),
      MissedProject.make({ projectId }),
      listedAt(9)
    );

    expect([known.isClosed, known.isStopped]).toStrictEqual([false, false]);
  });
});
