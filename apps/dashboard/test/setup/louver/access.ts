import { NameSchema } from "@louver/contracts/text";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import {
  AccessLimitsSchema,
  noLimits,
} from "@louver/contracts/user/access-limits";
import {
  AccessTokenIdSchema,
  AccessTokenSchema,
  AccessTokenSecretSchema,
} from "@louver/contracts/user/access-token";
import {
  AssistantIdSchema,
  AssistantSchema,
} from "@louver/contracts/user/assistant";
import {
  ExpirySchema,
  ExpiryTooLate,
} from "@louver/contracts/user/token-expiry";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { kiosk } from "../kiosk.ts";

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
];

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

export const accessCalls = RpcGroup.make(
  Rpc.make("accessTokens.create", {
    error: ExpiryTooLate,
    payload: {
      expiresAt: ExpirySchema,
      limits: AccessLimitsSchema,
      name: NameSchema,
    },
    success: Schema.Struct({
      secret: AccessTokenSecretSchema,
      token: AccessTokenSchema,
    }),
  }),
  Rpc.make("accessTokens.delete", {
    payload: { accessTokenId: AccessTokenIdSchema },
  }),
  Rpc.make("accessTokens.limit", {
    payload: { accessTokenId: AccessTokenIdSchema, limits: AccessLimitsSchema },
  }),
  Rpc.make("accessTokens.list", { success: Schema.Array(AccessTokenSchema) }),
  Rpc.make("assistants.disconnect", {
    payload: { assistantId: AssistantIdSchema },
  }),
  Rpc.make("assistants.limit", {
    payload: { assistantId: AssistantIdSchema, limits: AccessLimitsSchema },
  }),
  Rpc.make("assistants.list", { success: Schema.Array(AssistantSchema) })
);

export interface AccessStart {
  readonly assistants?: readonly (typeof AssistantSchema.Type)[];
  /** Whether new tokens must expire at `latestExpiry` or before. */
  readonly isLimited?: boolean;
  readonly tokens?: readonly (typeof AccessTokenSchema.Type)[];
}

const limitOne =
  <Item extends { readonly id: string; readonly limits: AccessLimits }>(
    id: Item["id"],
    limits: AccessLimits
  ) =>
  (items: readonly Item[]) =>
    Arr.map(items, (item) =>
      item.id === id ? Struct.assign(item, { limits }) : item
    );

/** The assistants and the tokens of the user. `endAll` is what a new password does to them. */
export const startAccess = Effect.fnUntraced(function* (start: AccessStart) {
  const assistants = yield* Ref.make(start.assistants ?? []);
  const tokens = yield* Ref.make(start.tokens ?? []);

  const handlers = accessCalls.toLayer({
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
    "accessTokens.delete": ({ accessTokenId }) =>
      Ref.update(
        tokens,
        Arr.filter(({ id }) => id !== accessTokenId)
      ),
    "accessTokens.limit": ({ accessTokenId, limits }) =>
      Ref.update(tokens, limitOne(accessTokenId, limits)),
    "accessTokens.list": () => Ref.get(tokens),
    "assistants.disconnect": ({ assistantId: id }) =>
      Ref.update(
        assistants,
        Arr.filter((assistant) => assistant.id !== id)
      ),
    "assistants.limit": ({ assistantId: id, limits }) =>
      Ref.update(assistants, limitOne(id, limits)),
    "assistants.list": () => Ref.get(assistants),
  });

  return {
    handlers,
    endAll: Effect.andThen(Ref.set(assistants, []), Ref.set(tokens, [])),
  };
});
