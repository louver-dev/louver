import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit-event";
import { EnvironmentIdSchema, SdkKeyIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import {
  jonas,
  kiosk,
  lena,
  mira,
  production,
  staging,
} from "../../setup/kiosk.ts";
import { entryOf, logOf } from "../../setup/louver/audit-log.ts";
import { flagOf } from "../../setup/overview.ts";

const { role } = HtmlLocator;
const { cases } = AuditEventSchema;

const projectId = kiosk.id;
const flag = flagOf(1);
const ownFlag = { flagId: flag.id, key: flag.key, projectId };
const oldFlag = { flagId: flagOf(2).id, projectId };

const environmentOf = (number: number) =>
  EnvironmentIdSchema.make(`019c0000-0000-7000-8000-00000000080${number}`);

const preview = environmentOf(1);

const inKiosk = logOf([
  entryOf(
    1,
    cases["flagConfig.saved"].make({
      ...ownFlag,
      environmentId: production.id,
      revision: 4,
    })
  ),
  entryOf(
    2,
    cases["flagConfig.saved"].make({
      ...oldFlag,
      environmentId: preview,
      key: EntityKeySchema.make("old-checkout"),
      revision: 1,
    })
  ),
  entryOf(
    3,
    cases["environment.deleted"].make({
      projectId,
      environmentId: preview,
      key: EntityKeySchema.make("preview"),
    })
  ),
  entryOf(
    4,
    cases["flagConfig.saved"].make({
      ...oldFlag,
      environmentId: environmentOf(2),
      key: EntityKeySchema.make("old-checkout"),
      revision: 2,
    })
  ),
  entryOf(5, cases["flag.deleted"].make({ ...oldFlag })),
  entryOf(
    6,
    cases["segment.created"].make({
      projectId,
      segmentId: SegmentIdSchema.make("019c0000-0000-7000-8000-000000000301"),
    }),
    { actorId: null }
  ),
  entryOf(
    7,
    cases["member.set"].make({ projectId, role: "viewer", userId: mira.id }),
    { actorId: "someone-who-left" }
  ),
  entryOf(
    8,
    cases["environment.renamed"].make({ projectId, environmentId: staging.id })
  ),
  entryOf(
    9,
    cases["sdkKey.created"].make({
      projectId,
      environmentId: production.id,
      kind: "server",
      lastCharacters: "Zm4Q",
      sdkKeyId: SdkKeyIdSchema.make("019c0000-0000-7000-8000-000000000302"),
    })
  ),
]);

const logAt = (search: string, log: ReturnType<typeof logOf>) =>
  browserAt(`/projects/kiosk/audit-log${search}`, {
    log,
    flags: [flag],
    isSignedIn: true,
  });

layer(logAt("", inKiosk), { buildPerTest: true })(
  "a sentence of the audit log",
  (it) => {
    it.effect("names what is gone by its key, if the log has it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* Effect.forEach(
          [
            "Lena Hofmann changed the rules of Flag 1 in Production.",
            "Lena Hofmann changed the rules of old-checkout in preview.",
            "Lena Hofmann deleted the environment preview.",
            "Lena Hofmann changed the rules of old-checkout in a deleted environment.",
            "Lena Hofmann deleted the flag old-checkout.",
            "The server or an app created the segment Beta testers.",
            "A removed person gave Mira Baumann the role Viewer in this project.",
          ],
          (sentence) => app.expect(Locator.text(sentence)).toExist(),
          { concurrency: 1, discard: true }
        );
      })
    );

    it.effect("leads to what it is about, but not to what is gone", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("link", { name: "Flag 1" }))
          .toHaveAttribute(
            "href",
            "/projects/kiosk/flags/flag-1?env=production&view=history"
          );

        yield* app
          .expect(role("link", { name: "Beta testers" }))
          .toHaveAttribute("href", "/projects/kiosk/segments/beta");

        yield* app
          .expect(role("link", { name: "Staging" }))
          .toHaveAttribute("href", "/projects/kiosk/settings");

        yield* app
          .expect(role("link", { name: "Production" }))
          .toHaveAttribute(
            "href",
            "/projects/kiosk/settings?env=production&view=sdk-keys"
          );

        yield* app
          .expect(role("link", { name: "Mira Baumann" }))
          .toHaveAttribute("href", "/projects/kiosk/settings?view=members");

        yield* app.expect(role("link", { name: "old-checkout" })).toBeAbsent();

        yield* app.expect(role("link", { name: "preview" })).toBeAbsent();
      })
    );
  }
);

const saved = { projectId, environmentId: preview, revision: 3 };

const inDeletedEnvironment = logOf([
  entryOf(1, cases["flagConfig.saved"].make({ ...ownFlag, ...saved })),
  entryOf(
    2,
    cases["segmentConfig.saved"].make({
      ...saved,
      segmentId: SegmentIdSchema.make("019c0000-0000-7000-8000-000000000301"),
    })
  ),
]);

layer(logAt("", inDeletedEnvironment))(
  "a sentence about an environment that is gone",
  (it) => {
    it.effect("leads to the flag or the segment without a history", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("link", { name: "Flag 1" }))
          .toHaveAttribute("href", "/projects/kiosk/flags/flag-1");

        yield* app
          .expect(role("link", { name: "Beta testers" }))
          .toHaveAttribute("href", "/projects/kiosk/segments/beta");
      })
    );
  }
);

const everywhere = logOf(
  Arr.map(
    [
      cases["user.renamed"].make({ userId: lena.id }),
      cases["user.renamed"].make({ userId: mira.id }),
      cases["user.ownerSet"].make({ owner: false, userId: jonas.id }),
      cases["flag.updated"].make(ownFlag),
    ],
    (event, index) => entryOf(index + 1, event)
  )
);

layer(logAt("?scope=installation", everywhere))(
  "a sentence about the whole installation",
  (it) => {
    it.effect("says in which project, and who changed their own name", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* Effect.forEach(
          [
            "Lena Hofmann changed their own name.",
            "Lena Hofmann changed the name of Mira Baumann.",
            "Lena Hofmann took the owner role from Jonas Öztürk.",
            "Lena Hofmann changed the details of Flag 1 in the project Kiosk.",
          ],
          (sentence) => app.expect(Locator.text(sentence)).toExist(),
          { concurrency: 1, discard: true }
        );
      })
    );
  }
);
