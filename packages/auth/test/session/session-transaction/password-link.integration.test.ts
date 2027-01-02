import { assert } from "@effect/vitest";
import { auditWithNames } from "@louver/auth/audit";
import { Mails } from "@louver/auth/mails";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Database } from "@louver/db/database";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onSqlite } from "@louver/server/test-databases";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";
import { connectUser } from "#test/setup/connected-user.ts";
import { savedAccess, withoutDeletesIn } from "#test/setup/endings.ts";
import { Owner, join } from "#test/setup/installation.ts";
import { MailServer } from "#test/setup/mails/mail-server.ts";
import { Server } from "#test/setup/node.ts";
import { baseUrl, servicesWith } from "#test/setup/services.ts";

const internalServerError = HttpStatus.fromLiteral("InternalServerError");
const ok = HttpStatus.fromLiteral("Ok");

const latest = Redacted.make("another good password");

const Installation = Owner.layer.pipe(
  Layer.provideMerge(Server),
  Layer.provideMerge(
    servicesWith(
      Mails.layer({ baseUrl, wakeAt: () => Effect.void }).pipe(
        Layer.provide(MailServer.mailer())
      )
    )
  ),
  Layer.provide(MailServer.layer)
);

const Services = PasswordLinks.layer.pipe(
  Layer.provideMerge(AuthTables.layer),
  Layer.provideMerge(Installation),
  Layer.provide(auditWithNames),
  Layer.provideMerge(Overtaking)
);

const saved = Effect.gen(function* () {
  const db = yield* Database;
  const { oauthAccessTokens, oauthRefreshTokens } = yield* AuthTables;
  const accessTokens = yield* db.select().from(oauthAccessTokens);
  const refreshTokens = yield* db.select().from(oauthRefreshTokens);

  return {
    ...(yield* savedAccess),
    assistantTokens: [...accessTokens, ...refreshTokens],
  };
});

onSqlite(Services, (it) => {
  it.effect(
    "a new password from a link that cannot end everything saves nothing, and the link still works",
    () =>
      Effect.gen(function* () {
        const user = yield* connectUser();
        const { createLink } = yield* Owner;
        const links = yield* PasswordLinks;

        yield* user.rpc("accessTokens.create", {
          expiresAt: Option.none(),
          limits: noLimits,
          name: NameSchema.make("Script"),
        });

        const link = yield* createLink(user.user.id);

        yield* links.add(user.user.id);

        const before = yield* saved;

        const failed = yield* user
          .setPassword(link, latest)
          .pipe(withoutDeletesIn("louver_access_tokens"));

        const after = yield* saved;
        const next = yield* user.setPassword(link, latest);
        const { mails, ...access } = yield* saved;

        assert.deepStrictEqual([failed, next], [internalServerError, ok]);

        assert.deepStrictEqual(after, before);

        assert.deepStrictEqual(
          Arr.map([before.mails, mails], (waiting) =>
            Arr.flatMap(waiting, ({ linkId, userId }) =>
              userId === user.user.id ? [Predicate.isNotNull(linkId)] : []
            )
          ),
          [[true], [false]]
        );

        assert.isFalse(
          Arr.some(
            [
              ...access.accessTokens,
              ...access.assistantTokens,
              ...access.assistants,
              ...access.sessions,
            ],
            ({ userId }) => userId === user.user.id
          )
        );

        assert.isFalse(
          Arr.some(access.verifications, ({ value }) => value === user.user.id)
        );
      })
  );

  it.effect("a link works although the session of the browser ends", () =>
    Effect.gen(function* () {
      const { createLink } = yield* Owner;
      const browser = yield* join();
      const { email, id } = browser.user;
      const link = yield* createLink(id);

      const [status, { sessions }] = yield* overtake({
        before: "transaction",
        first: browser.setPassword(link, latest),
        second: browser.post("/sign-out", {}).pipe(Effect.andThen(savedAccess)),
      });

      const withLatest = yield* browser.signIn(email, latest);

      assert.isFalse(Arr.some(sessions, ({ userId }) => userId === id));

      assert.deepStrictEqual([status, withLatest], [ok, ok]);
    })
  );
});
