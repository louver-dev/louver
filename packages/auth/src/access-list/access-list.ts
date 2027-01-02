import {
  AssistantRowSchema,
  TokenRowSchema,
} from "@louver/contracts/list/access/answer";
import type {
  AccessQuestionSchema,
  AssistantsPageSchema,
  TokensPageSchema,
} from "@louver/contracts/list/access/answer";
import {
  assistantsPageOf,
  tokensPageOf,
} from "@louver/contracts/list/access/page";
import { reachIn } from "@louver/contracts/list/access/reach";
import { ListPageSchema, SameSchema } from "@louver/contracts/list/answer";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import type { UserId } from "@louver/contracts/user/user";
import { digestMaker } from "@louver/server/digest";
import { Projects } from "@louver/server/projects";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { AccessTokens } from "#auth/user/access-tokens.ts";
import { Assistants } from "#auth/user/assistants.ts";

type Question = typeof AccessQuestionSchema.Type & {
  readonly known?: string;
  readonly rows: number;
};

const reachAdder = Effect.map(Projects, ({ list }) =>
  Effect.fnUntraced(function* <Row extends { readonly limits: AccessLimits }>(
    rows: readonly Row[]
  ) {
    if (Arr.every(rows, ({ limits }) => limits.projects === "all")) {
      return rows;
    }

    const projects = yield* list;
    const reachOf = reachIn(projects);

    return Arr.map(rows, (row) =>
      Option.match(reachOf(row.limits), {
        onNone: () => row,
        onSome: (reach) => ({ ...row, reach }),
      })
    );
  })
);

/** Searches in what acts for a user without the password. */
export class AccessList extends Context.Service<
  AccessList,
  {
    /** The first `rows` of the access tokens that fit the search, the oldest first. In a search, the best matches come before the others. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly tokens: (
      userId: UserId,
      question: Question
    ) => Effect.Effect<typeof SameSchema.Type | typeof TokensPageSchema.Type>;
    /** The same for the assistants that can still act as the user. */
    readonly assistants: (
      userId: UserId,
      question: Question
    ) => Effect.Effect<
      typeof AssistantsPageSchema.Type | typeof SameSchema.Type
    >;
  }
>()("@louver/auth/access-list/access-list/AccessList") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const accessTokens = yield* AccessTokens;
      const assistants = yield* Assistants;
      const addReach = yield* reachAdder;
      const makeDigest = yield* digestMaker;

      const answerWith = <Row extends { readonly limits: AccessLimits }, I>(
        row: Schema.Codec<Row, I>
      ) => {
        const digestOf = makeDigest(
          Schema.Struct({
            ...Struct.pick(ListPageSchema.fields, ["count", "total"]),
            rows: Schema.Array(row),
          })
        );

        return Effect.fnUntraced(function* (
          found: {
            readonly count: number;
            readonly rows: readonly Row[];
            readonly total: number;
          },
          known: string | undefined
        ) {
          const shown = { ...found, rows: yield* addReach(found.rows) };
          const digest = yield* digestOf(shown);

          return digest === known
            ? SameSchema.make({})
            : { _tag: "Page" as const, ...shown, digest };
        });
      };

      const answerTokens = answerWith(TokenRowSchema);
      const answerAssistants = answerWith(AssistantRowSchema);

      return AccessList.of({
        assistants: Effect.fn("AccessList.assistants")(function* (
          userId,
          { known, ...search }
        ) {
          const all = yield* assistants.list(userId);

          return yield* answerAssistants(assistantsPageOf(all, search), known);
        }),
        tokens: Effect.fn("AccessList.tokens")(function* (
          userId,
          { known, ...search }
        ) {
          const all = yield* accessTokens.list(userId);

          return yield* answerTokens(tokensPageOf(all, search), known);
        }),
      });
    })
  ).pipe(
    Layer.provide([
      AccessTokens.layer,
      Assistants.layer,
      Digest.layerWebCrypto,
      Projects.layer,
    ])
  );
}
