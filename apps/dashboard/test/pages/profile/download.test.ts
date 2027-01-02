import { assert, layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";
import * as TestFiles from "effect/ui/html/testing/TestFiles";
import * as Locator from "effect/ui/testing/Locator";

import { alert, browserAt, openApp } from "#test/setup/browser.ts";
import { lena, tom } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";

const download = button("Download my data");
const done = Locator.text("Your browser saves the file now.");

const ContentSchema = Schema.fromJsonString(
  Schema.Struct({
    account: Schema.Struct({ email: Schema.String }),
    auditLog: Schema.Array(Schema.Struct({ createdAt: Schema.String })),
  })
);

const entries = Arr.makeBy(5, (index) =>
  entryOf(index + 1, AuditEventSchema.cases["mailBrand.saved"].make({}))
);

const byTom = entryOf(6, AuditEventSchema.cases["mailBrand.saved"].make({}), {
  actorId: tom.id,
  actorName: tom.name,
});

const profile = Layer.suspend(() =>
  Layer.merge(
    browserAt("/profile", {
      isSignedIn: true,
      log: logOf([...entries, byTom]),
    }),
    TestFiles.layer
  )
);

layer(profile, { buildPerTest: true })("the data of a user", (it) => {
  it.effect("comes as a file with all parts of the log", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const files = yield* TestFiles.TestFiles;

      yield* app.click(download);

      yield* app.expect(done).toExist();

      const [file] = files.downloads();

      assert.strictEqual(file?.name, "louver-data-1970-01-01.json");

      const content = yield* Effect.promise(() => new Response(file).text());

      const { account, auditLog } =
        yield* Schema.decodeEffect(ContentSchema)(content);

      assert.strictEqual(account.email, lena.email);

      assert.deepStrictEqual(
        Arr.map(auditLog, ({ createdAt }) => createdAt),
        Arr.map(entries, ({ createdAt }) => createdAt.toISOString())
      );
    })
  );

  it.effect("says so if the server does not answer, and comes later", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const files = yield* TestFiles.TestFiles;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "gone");

      yield* app.click(download);

      yield* app
        .expect(alert)
        .toHaveText("Louver does not answer. Try again in a moment.");

      assert.lengthOf(files.downloads(), 0);

      yield* Ref.set(mood, "late");

      yield* app.click(download);

      yield* app.expect(alert).toBeAbsent();

      yield* TestClock.adjust("1 minute");

      yield* app.expect(done).toExist();

      assert.lengthOf(files.downloads(), 1);
    })
  );
});
