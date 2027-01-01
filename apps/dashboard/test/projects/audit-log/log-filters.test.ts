import { describe, expect, it } from "@effect/vitest";

import { AppRoute } from "#dashboard/routes.ts";
import { filtersFor, subjectsAt } from "#test/projects/audit-log-logic.ts";
import { kiosk, lena } from "#test/setup/kiosk.ts";

const limit = 30;

describe("a full filter", () => {
  it("never asks the server for more values than it takes", () => {
    const { isFull, pick, search } = filtersFor(limit + 1);

    expect(isFull).toBe(true);

    expect(search.person).toHaveLength(limit);

    expect(pick(lena.id)).toStrictEqual(search);

    expect(pick("person-3").person).toHaveLength(limit - 1);
  });
});

describe("the filter for the kind of change", () => {
  it("offers sign-ins and mails only in the log of the installation", () => {
    const inProject = subjectsAt(
      AppRoute.AuditLog({
        params: { projectKey: kiosk.key },
        search: { about: [], env: [], person: [] },
      })
    );

    const inInstallation = subjectsAt(
      AppRoute.InstallationLog({ search: { about: [], person: [] } })
    );

    expect(inInstallation).toContain("Sign-ins");

    expect(inInstallation).toContain("Mails");

    expect(inProject).toContain("Flags");

    expect(inProject).not.toContain("Sign-ins");

    expect(inProject).not.toContain("Mails");
  });
});
