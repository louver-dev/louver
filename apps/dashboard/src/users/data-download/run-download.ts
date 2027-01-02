import type { AuditRecordIdSchema } from "@louver/contracts/audit/event";
import {
  UserDataSchema,
  UserEntrySchema,
} from "@louver/contracts/audit/user-data";
import { UserIdSchema } from "@louver/contracts/user/user";
import { UserDataRpcs } from "@louver/rpc/user-data";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as HtmlFiles from "effect/ui/html/HtmlFiles";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ListEntries } from "#dashboard/projects/queries/project/list-entries.ts";
import { stalePeople } from "#dashboard/projects/queries/project/stale-people.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

const DataFileSchema = Schema.fromJsonString(
  Schema.toCodecJson(
    Schema.Struct({
      about: Schema.String,
      createdAt: Schema.DateTimeUtc,
      ...UserDataSchema.fields,
      auditLog: Schema.Array(UserEntrySchema),
    })
  ),
  { space: 2 }
);

/** Gives the person a JSON file with everything that Louver stores about a user. `about` stands at the top of the file. */
export class RunDownload extends Command.Service<RunDownload>()(
  "users/RunDownload",
  {
    args: { about: Schema.String, userId: UserIdSchema },
    error: UiRpc.schemas({ group: UserDataRpcs, tag: "userData.load" }).error,
    invalidates: () => [ListEntries, ...stalePeople()],
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const louver = yield* LouverClient;

      const entriesOf = (userId: typeof UserIdSchema.Type) =>
        Stream.paginate(
          Option.none<typeof AuditRecordIdSchema.Type>(),
          (after) =>
            louver["userData.entries"]({
              userId,
              ...Option.match(after, {
                onNone: () => ({}),
                onSome: (id) => ({ after: id }),
              }),
            }).pipe(
              Effect.map(
                ({ entries, next }) =>
                  [entries, Option.map(next, Option.some)] as const
              )
            )
        ).pipe(Stream.runCollect);

      return Effect.fnUntraced(function* ({ about, userId }) {
        const data = yield* louver["userData.load"]({ userId });
        const auditLog = yield* entriesOf(userId);
        const createdAt = yield* DateTime.now;

        const content = yield* Schema.encodeEffect(DataFileSchema)({
          about,
          createdAt,
          ...data,
          auditLog,
        }).pipe(Effect.orDie);

        const day = DateTime.formatIsoDateUtc(createdAt);

        yield* HtmlFiles.download(
          new File([content], `louver-data-${day}.json`, {
            type: "application/json",
          })
        );
      }, UiRpc.wrap);
    })
  );

  static readonly live = changeLayer(this, { isRead: true });
}
