import * as Schema from "effect/Schema";

const IssuesSchema = Schema.Array(
  Schema.Struct({
    message: Schema.String,
    path: Schema.Array(Schema.Union([Schema.String, Schema.Natural])),
  })
);

/** The configuration is not valid. Each issue has a message and the path of the field. */
export class InvalidConfig extends Schema.TaggedError<
  InvalidConfig,
  { readonly brand: unique symbol }
>()("InvalidConfig", { issues: IssuesSchema }) {}

/** The flag is not valid. Each issue has a message and the path of the field. */
export class InvalidFlag extends Schema.TaggedError<
  InvalidFlag,
  { readonly brand: unique symbol }
>()("InvalidFlag", { issues: IssuesSchema }) {}
