import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert } from "@effect/vitest";
import { auditWithNames } from "@louver/auth/audit";
import { Mails } from "@louver/auth/mails";
import { Database } from "@louver/db/database";
import { onSqlite } from "@louver/server/test-databases";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Queue from "effect/Queue";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";
import { Owner, Routes, openBrowser } from "#test/setup/installation.ts";
import { servicesWith } from "#test/setup/services.ts";

class ServerLog extends Context.Service<ServerLog, Queue.Queue<string>>()(
  "@louver/auth/test/session/plugins/forgotten-password/log.integration.test/ServerLog"
) {
  static readonly layer = Layer.effect(this, Queue.unbounded<string>());

  static readonly logger = this.pipe(
    Effect.map((lines) =>
      Logger.layer([
        Logger.map(Logger.formatJson, (line) => {
          Queue.offerUnsafe(lines, line);
        }),
      ])
    ),
    Layer.unwrap
  );
}

const requestLog = HttpRouter.middleware(
  (handler) => Effect.provide(handler, Logger.layer([])),
  { global: true }
);

const BrokenMails = Layer.succeed(Mails, {
  add: () => Effect.die(new Error("No space left.")),
  isOn: true,
  sendDue: Effect.void,
  sendTest: () => Effect.void,
});

const Server = HttpRouter.serve(Layer.provide(Routes, requestLog), {
  disableListenLog: true,
  disableLogger: true,
}).pipe(Layer.provideMerge(NodeHttpServer.layerTest));

const Services = Owner.layer.pipe(
  Layer.provideMerge(Server),
  Layer.provideMerge(servicesWith(BrokenMails)),
  Layer.provide(auditWithNames),
  Layer.provideMerge(ServerLog.logger),
  Layer.provideMerge(ServerLog.layer),
  Layer.provideMerge(AuthTables.layer)
);

onSqlite(Services, (it) => {
  it.effect(
    "a link that Louver cannot mail is not saved, and the log says why",
    () =>
      Effect.gen(function* () {
        const lines = yield* ServerLog;
        const { user } = yield* Owner;
        const { askForLink } = yield* openBrowser();
        const db = yield* Database;
        const { verifications } = yield* AuthTables;

        yield* askForLink(user.email);

        const line = yield* Queue.take(lines).pipe(
          Effect.repeat({ until: Str.includes("No space left.") })
        );

        const saved = yield* db.$count(verifications);

        assert.notInclude(line, user.email);

        assert.strictEqual(saved, 0);
      })
  );
});
