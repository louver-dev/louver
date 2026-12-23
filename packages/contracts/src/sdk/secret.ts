import * as Schema from "effect/Schema";

export const SdkSecretSchema = Schema.Redacted(
  Schema.String.check(
    Schema.isPattern(/^louver_(?:server|client)_[\w-]{43}$/u, {
      expected: "an SDK key of Louver",
    })
  )
);

export type SdkSecret = typeof SdkSecretSchema.Type;

export class SdkKeyRejected extends Schema.TaggedError<
  SdkKeyRejected,
  { readonly brand: unique symbol }
>()("SdkKeyRejected", {}) {}

export class ServerKeyRequired extends Schema.TaggedError<
  ServerKeyRequired,
  { readonly brand: unique symbol }
>()("ServerKeyRequired", {}) {}
