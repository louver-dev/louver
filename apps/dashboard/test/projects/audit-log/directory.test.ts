import { describe, expect, it } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { flagOf } from "@louver/contracts/test-overview";
import { namedRecord } from "@louver/rpc/named-record";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { directoryOf } from "#dashboard/projects/audit-log/directory.ts";
import { bakery, kiosk } from "#test/setup/kiosk.ts";
import { entryOf } from "#test/setup/louver/audit-log.ts";

const { cases } = AuditEventSchema;
const { id: flagId, key, name } = flagOf(1);

const projectOf = (project: typeof kiosk) => ({
  ...project,
  projectId: project.id,
});

const existing = {
  environment: [],
  flag: [{ key, name, id: flagId, projectId: kiosk.id }],
  people: [],
  project: [projectOf(kiosk), projectOf(bakery)],
  segment: [],
};

const own = cases["flag.updated"].make({ flagId, projectId: kiosk.id });

const elsewhere = cases["flag.updated"].make({ flagId, projectId: bakery.id });

const otherKind = cases["segment.updated"].make({
  projectId: kiosk.id,
  segmentId: SegmentIdSchema.make(flagId),
});

const entriesOf = (
  events: readonly (typeof AuditEventSchema.Type)[],
  now: Parameters<typeof namedRecord>[1] = existing
) =>
  Arr.map(events, (event, index) =>
    namedRecord(entryOf(events.length - index, event), now)
  );

const thingsOf = (events: readonly (typeof AuditEventSchema.Type)[]) => {
  const entries = entriesOf(events);
  const thingsIn = directoryOf(entries);

  return Arr.map(entries, (entry) => {
    const { flag, segment } = thingsIn(entry);

    return "segmentId" in entry.event ? segment : flag;
  });
};

const here = {
  key: Option.some(key),
  name: Option.some(name),
  state: "here",
};

const gone = { key: Option.none(), name: Option.none(), state: "gone" };

describe("an entry with the id of a flag that is not its own", () => {
  it.each([
    ["another project", elsewhere],
    ["another kind", otherKind],
  ])("neither takes the name of the flag nor hides it, for %s", (_, mixed) => {
    expect(thingsOf([own, mixed])).toStrictEqual([here, gone]);

    expect(thingsOf([mixed, own])).toStrictEqual([gone, here]);
  });
});

describe("a project with the key of one that is gone", () => {
  it("does not give its name to the entries of the other one", () => {
    const again = { ...bakery, key: kiosk.key };

    const entries = entriesOf(
      Arr.map([again, kiosk], ({ id: projectId, key: projectKey }) =>
        cases["project.created"].make({ key: projectKey, projectId })
      ),
      { ...existing, project: [projectOf(again)] }
    );

    expect(
      Arr.map(entries, (entry) => directoryOf(entries)(entry).project)
    ).toStrictEqual([
      {
        key: Option.some(kiosk.key),
        name: Option.some(bakery.name),
        state: "here",
      },
      { key: Option.none(), name: Option.some(kiosk.key), state: "gone" },
    ]);
  });
});
