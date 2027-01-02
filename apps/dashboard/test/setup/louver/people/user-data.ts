import { AuditEventSchema } from "@louver/contracts/audit/event";
import { Forbidden } from "@louver/contracts/project/access";
import { UserNotFound } from "@louver/contracts/user/user";
import type { UserId, UserSchema } from "@louver/contracts/user/user";
import { CurrentUser } from "@louver/rpc/current-user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import { entryOf } from "#test/setup/louver/audit-log.ts";
import type { Entry } from "#test/setup/louver/audit-log.ts";
import type { HandlersOf } from "#test/setup/louver/calls.ts";

const pageSize = 2;

const mayRead = Effect.fnUntraced(function* (userId: UserId) {
  const { id, owner } = yield* CurrentUser;

  return owner || id === userId
    ? undefined
    : yield* new Forbidden({ needs: "owner" });
});

/** The handlers that give people their data: the account, and the entries of the `log` by them, two at a time. The `log` says who asked for the data of somebody else. */
export const userDataHandlers = (
  log: Ref.Ref<readonly Entry[]>,
  everybody: Effect.Effect<readonly (typeof UserSchema.Type)[]>
) =>
  ({
    "userData.entries": Effect.fnUntraced(function* ({ after, userId }) {
      yield* mayRead(userId);

      const entries = yield* Ref.get(log);

      const rest = Arr.filter(
        entries,
        ({ actorId, id }) => actorId === userId && id > (after ?? "")
      );

      const page = Arr.take(rest, pageSize);

      return {
        entries: Arr.map(page, ({ createdAt, event }) => ({
          createdAt,
          about: Option.none(),
          by: Option.some("thisUser" as const),
          details: {},
          event: event._tag,
          name: Option.none(),
        })),
        next: Arr.last(page).pipe(
          Option.filter(() => rest.length > pageSize),
          Option.map(({ id }) => id)
        ),
      };
    }),
    "userData.load": Effect.fnUntraced(function* ({ userId }) {
      yield* mayRead(userId);

      const people = yield* everybody;

      const account = yield* Effect.fromOption(
        Arr.findFirst(people, ({ id }) => id === userId),
        () => new UserNotFound({ userId })
      );

      const { id } = yield* CurrentUser;

      yield* Ref.update(log, (entries) =>
        id === userId
          ? entries
          : [
              ...entries,
              entryOf(
                entries.length + 1,
                AuditEventSchema.cases["user.dataRequested"].make({ userId })
              ),
            ]
      );

      return {
        account,
        accessTokens: [],
        assistants: [],
        maintainedFlags: [],
        roles: [],
        sessions: [],
        twoFactor: Option.none(),
        waitingMails: [],
      };
    }),
  }) satisfies HandlersOf<"userData">;
