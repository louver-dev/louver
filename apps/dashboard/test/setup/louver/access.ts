import { reachIn } from "@louver/contracts/list/access/reach";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { NameSchema } from "@louver/contracts/text";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { noLimits } from "@louver/contracts/user/access-limits";
import {
  AccessTokenIdSchema,
  AccessTokenNotFound,
  AccessTokenSchema,
} from "@louver/contracts/user/access-token";
import {
  AssistantIdSchema,
  AssistantNotFound,
  AssistantSchema,
} from "@louver/contracts/user/assistant";
import { ExpiryTooLate } from "@louver/contracts/user/token-expiry";
import type { CurrentUser } from "@louver/rpc/current-user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";

import { kiosk } from "#test/setup/kiosk.ts";

import type { HandlersOf } from "./calls.ts";

const day = (text: string) => DateTime.toDateUtc(DateTime.makeUnsafe(text));

const assistantId = (digit: string) =>
  AssistantIdSchema.make(Str.repeat(64)(digit));

/** Two connections of the same assistant, for example from two computers. */
export const claudeTwice = [
  AssistantSchema.make({
    id: assistantId("a"),
    name: "Claude Code",
    website: "assistant.example",
    limits: noLimits,
    connectedAt: day("1969-11-14T00:00:00Z"),
    lastSeenAt: day("1969-12-31T18:00:00Z"),
  }),
  AssistantSchema.make({
    id: assistantId("b"),
    name: "Claude Code",
    website: "assistant.example",
    limits: { projects: [kiosk.id], readOnly: true },
    connectedAt: day("1969-12-16T00:00:00Z"),
    lastSeenAt: day("1969-12-29T00:00:00Z"),
  }),
] as const;

export const releaseToken = AccessTokenSchema.make({
  id: AccessTokenIdSchema.make("019c0000-0000-7000-8000-000000000201"),
  name: NameSchema.make("Release script"),
  lastCharacters: "x7Kq",
  limits: noLimits,
  createdAt: day("1969-10-24T00:00:00Z"),
  expiresAt: Option.none(),
});

/** The secret of every new token. */
export const newSecret = `louver_token_${Str.repeat(43)("s")}`;

const latestExpiry = day("1970-01-31T00:00:00Z");

export interface AccessStart {
  readonly assistants?: readonly (typeof AssistantSchema.Type)[];
  /** Whether new tokens must expire at `latestExpiry` or before. */
  readonly isLimited?: boolean;
  readonly tokens?: readonly (typeof AccessTokenSchema.Type)[];
}

const limitOne = <
  Item extends { readonly id: string; readonly limits: AccessLimits },
  E,
>(
  items: Ref.Ref<readonly Item[]>,
  { id, limits }: Pick<Item, "id"> & { readonly limits: AccessLimits },
  notFound: E
) =>
  Ref.get(items).pipe(
    Effect.filterOrFail(
      (all) => Arr.some(all, (item) => item.id === id),
      () => notFound
    ),
    Effect.andThen(
      Ref.update(items, (all) =>
        Arr.map(all, (item) => (item.id === id ? { ...item, limits } : item))
      )
    )
  );

const withReach =
  (projects: readonly (typeof ProjectSchema.Type)[]) =>
  <Item extends { readonly limits: AccessLimits }>(item: Item) =>
    Option.match(reachIn(projects)(item.limits), {
      onNone: () => item,
      onSome: (reach) => ({ ...item, reach }),
    });

/** The assistants and the tokens of the user, who sees these `projects`. `endAll` is what a new password does to them. */
export const startAccess = Effect.fnUntraced(function* (
  start: AccessStart,
  projects: Effect.Effect<
    readonly (typeof ProjectSchema.Type)[],
    never,
    CurrentUser
  >
) {
  const assistants = yield* Ref.make(start.assistants ?? []);
  const tokens = yield* Ref.make(start.tokens ?? []);

  const listed = <Item extends { readonly limits: AccessLimits }>(
    items: Ref.Ref<readonly Item[]>
  ) =>
    Effect.zipWith(Ref.get(items), projects, (all, visible) => {
      const add = withReach(visible);

      return Arr.map(all, (item) => add(item));
    });

  const handlers = {
    "accessTokens.create": Effect.fnUntraced(function* ({
      expiresAt,
      limits,
      name,
    }) {
      const isTooLate = !Option.exists(expiresAt, (at) => at <= latestExpiry);

      if (start.isLimited === true && isTooLate) {
        return yield* new ExpiryTooLate({ latest: latestExpiry });
      }

      const token = AccessTokenSchema.make({
        expiresAt,
        limits,
        name,
        createdAt: yield* DateTime.nowAsDate,
        id: AccessTokenIdSchema.make("019c0000-0000-7000-8000-000000000202"),
        lastCharacters: Str.takeRight(newSecret, 4),
      });

      yield* Ref.update(tokens, Arr.append(token));

      return { token, secret: Redacted.make(newSecret) };
    }),
    "accessTokens.delete": Effect.fnUntraced(function* ({ accessTokenId }) {
      const all = yield* Ref.get(tokens);
      const others = Arr.filter(all, ({ id }) => id !== accessTokenId);

      if (others.length === all.length) {
        return yield* new AccessTokenNotFound({ accessTokenId });
      }

      return yield* Ref.set(tokens, others);
    }),
    "accessTokens.limit": ({ accessTokenId, limits }) =>
      limitOne(
        tokens,
        { id: accessTokenId, limits },
        new AccessTokenNotFound({ accessTokenId })
      ),
    "accessTokens.list": () => listed(tokens),
    "assistants.disconnect": Effect.fnUntraced(function* (ref) {
      const all = yield* Ref.get(assistants);
      const others = Arr.filter(all, ({ id }) => id !== ref.assistantId);

      if (others.length === all.length) {
        return yield* new AssistantNotFound(ref);
      }

      return yield* Ref.set(assistants, others);
    }),
    "assistants.limit": ({ assistantId: id, limits }) =>
      limitOne(
        assistants,
        { id, limits },
        new AssistantNotFound({ assistantId: id })
      ),
    "assistants.list": () => listed(assistants),
  } satisfies HandlersOf<"accessTokens" | "assistants">;

  return {
    handlers,
    endAll: Effect.andThen(Ref.set(assistants, []), Ref.set(tokens, [])),
  };
});
