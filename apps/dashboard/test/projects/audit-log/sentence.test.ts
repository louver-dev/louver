import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import { EnvironmentIdSchema, SdkKeyIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { flagOf } from "@louver/contracts/test-overview";
import { noLimits } from "@louver/contracts/user/access-limits";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import {
  jonas,
  kiosk,
  lena,
  mira,
  production,
  staging,
} from "#test/setup/kiosk.ts";
import { releaseToken } from "#test/setup/louver/access.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";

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
    { actorId: null, actorName: null }
  ),
  entryOf(
    7,
    cases["member.set"].make({ projectId, role: "viewer", userId: mira.id }),
    { actorId: "someone-who-left", actorName: null }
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

const logAt = (address: string, log: ReturnType<typeof logOf>) =>
  browserAt(address, {
    log,
    flags: [flag],
    isSignedIn: true,
  });

layer(logAt("/projects/kiosk/audit-log", inKiosk), { buildPerTest: true })(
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
            "/projects/kiosk/flags/flag-1?env=production&revision=4&view=history"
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
  entryOf(
    3,
    cases["flagConfig.saved"].make({
      ...ownFlag,
      environmentId: environmentOf(3),
      environmentKey: EntityKeySchema.make("load-test"),
      key: EntityKeySchema.make("old-checkout"),
      flagId: flagOf(9).id,
      revision: 5,
    })
  ),
]);

layer(logAt("/projects/kiosk/audit-log", inDeletedEnvironment))(
  "a sentence about an environment that is gone",
  (it) => {
    it.effect("has the key of the environment, if the log has it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(
            Locator.text(
              "Lena Hofmann changed the rules of old-checkout in load-test."
            )
          )
          .toExist();
      })
    );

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

const ada = UserIdSchema.make("ada");
const byAda = { actorId: ada, actorName: "Ada Old" };

const afterRemoval = logOf([
  entryOf(1, cases["user.created"].make({ userId: ada })),
  entryOf(2, cases["flag.updated"].make(ownFlag), byAda),
  entryOf(3, cases["user.renamed"].make({ userId: ada, userName: "Ada New" }), {
    ...byAda,
    actorName: "Ada New",
  }),
  entryOf(4, cases["user.removed"].make({ userId: ada, userName: "Ada New" })),
  entryOf(5, cases["user.removed"].make({ userId: UserIdSchema.make("bob") })),
  entryOf(6, cases["flag.updated"].make(ownFlag), { actorName: "Old name" }),
]);

layer(logAt("/audit-log", afterRemoval))(
  "a sentence about a person who is gone",
  (it) => {
    it.effect("has their last name, and says that they are gone", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* Effect.forEach(
          [
            "Lena Hofmann created an account for Ada New (removed).",
            "Ada New (removed) changed the details of Flag 1 in the project Kiosk.",
            "Ada New (removed) changed their own name.",
            "Lena Hofmann removed Ada New from this installation.",
            "Lena Hofmann removed a person from this installation.",
            "Lena Hofmann changed the details of Flag 1 in the project Kiosk.",
          ],
          (sentence) => app.expect(Locator.text(sentence)).toExist(),
          { concurrency: 1, discard: true }
        );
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
      cases["user.twoFactorSet"].make({ enabled: true, userId: lena.id }),
      cases["user.twoFactorSet"].make({ enabled: false, userId: lena.id }),
      cases["user.twoFactorSet"].make({ enabled: false, userId: jonas.id }),
      cases["user.backupCodesRenewed"].make({ userId: lena.id }),
      cases["user.passwordChanged"].make({ userId: lena.id }),
      cases["user.passwordLinkUsed"].make({ userId: lena.id }),
      cases["user.signedIn"].make({ method: "password", userId: lena.id }),
      cases["user.signedIn"].make({ method: "appCode", userId: lena.id }),
      cases["user.signedIn"].make({ method: "backupCode", userId: lena.id }),
      cases["accessToken.limited"].make({
        accessTokenId: releaseToken.id,
        limits: { projects: "all", readOnly: true },
        userId: lena.id,
      }),
      cases["accessToken.limited"].make({
        accessTokenId: releaseToken.id,
        limits: noLimits,
        userId: lena.id,
      }),
      cases["flag.updated"].make(ownFlag),
    ],
    (event, index) => entryOf(index + 1, event)
  )
);

layer(logAt("/audit-log", everywhere))(
  "a sentence about the whole installation",
  (it) => {
    it.effect("says in which project, and who changed their own account", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* Effect.forEach(
          [
            "Lena Hofmann changed their own name.",
            "Lena Hofmann changed the name of Mira Baumann.",
            "Lena Hofmann took the owner role from Jonas Öztürk.",
            "Lena Hofmann turned on two-factor authentication for their own account.",
            "Lena Hofmann turned off two-factor authentication for their own account.",
            "Lena Hofmann turned off two-factor authentication for Jonas Öztürk.",
            "Lena Hofmann created new backup codes for their own account.",
            "Lena Hofmann changed their own password.",
            "Lena Hofmann set a new password with a link.",
            "Lena Hofmann signed in with the password.",
            "Lena Hofmann signed in with the password and a code from the authenticator app.",
            "Lena Hofmann signed in with the password and a backup code.",
            "Lena Hofmann allowed a token only to read.",
            "Lena Hofmann allowed a token to read and change.",
            "Lena Hofmann changed the details of Flag 1 in the project Kiosk.",
          ],
          (sentence) => app.expect(Locator.text(sentence)).toExist(),
          { concurrency: 1, discard: true }
        );
      })
    );
  }
);
