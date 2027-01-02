import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { FlagsRequestSchema } from "@louver/api/sdk";
import { KeySchema } from "@louver/contracts/key";
import {
  AttributeConditionSchema,
  ConditionSchema,
} from "@louver/contracts/ruleset/condition";
import { FlagSchema } from "@louver/contracts/ruleset/flag";
import { RulesetUpdateSchema } from "@louver/contracts/ruleset/ruleset";
import {
  KeyListSchema,
  SegmentSchema,
} from "@louver/contracts/ruleset/segment";
import { ServeSchema } from "@louver/contracts/ruleset/serve";
import {
  AttributeDescriptionSchema,
  DescribedContextsSchema,
} from "@louver/contracts/sdk/contexts";
import { ServedUpdateSchema } from "@louver/contracts/sdk/served-flags";
import * as Arr from "effect/Array";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as JsonSchema from "effect/JsonSchema";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import type * as SchemaAST from "effect/SchemaAST";

const folder = "docs/sdk-protocol";

class ProtocolOutdated extends Schema.TaggedError<
  ProtocolOutdated,
  { readonly brand: unique symbol }
>()("ProtocolOutdated", { file: Schema.String }) {
  override get message() {
    return `${this.file} is out of date. Run \`vpx packages/api/protocol.run.ts --write\` and commit it`;
  }
}

const files = {
  contexts: {
    schema: DescribedContextsSchema,
    title: "What an app says about the attributes of its users",
  },
  "flags-request": {
    schema: FlagsRequestSchema,
    title: "What an SDK sends to get the values of one user",
  },
  rules: {
    schema: RulesetUpdateSchema,
    title: "An event with rules, for an SDK with a server key",
  },
  values: {
    schema: ServedUpdateSchema,
    title: "An event with the values of one user",
  },
};

const named = Record.toEntries({
  AttributeCondition: AttributeConditionSchema,
  AttributeDescription: AttributeDescriptionSchema,
  AttributeTest: AttributeConditionSchema.fields.test,
  Condition: ConditionSchema,
  Flag: FlagSchema,
  Key: KeySchema,
  KeyList: KeyListSchema,
  Segment: SegmentSchema,
  Serve: ServeSchema,
});

const names = new Map<SchemaAST.AST, string>(
  Arr.map(named, ([name, schema]) => [Schema.toCodecJson(schema).ast, name])
);

const encodeJson = Schema.encodeEffect(
  Schema.fromJsonString(Schema.Unknown, { space: 2 })
);

const render = Effect.fnUntraced(function* (name: keyof typeof files) {
  const { schema, title } = files[name];

  const document = Schema.toJsonSchemaDocument(schema, {
    referencePolicy: ({ ast }) => names.get(ast),
  });

  const text = yield* encodeJson({
    $schema: JsonSchema.META_SCHEMA_URI_DRAFT_2020_12,
    title,
    ...document.schema,
    $defs: document.definitions,
  });

  return { file: `${folder}/${name}.gen.json`, text: `${text}\n` };
});

const write = Effect.fnUntraced(function* (name: keyof typeof files) {
  const fs = yield* FileSystem.FileSystem;
  const { file, text } = yield* render(name);

  yield* fs.writeFileString(file, text);
});

const check = Effect.fnUntraced(function* (name: keyof typeof files) {
  const fs = yield* FileSystem.FileSystem;
  const { file, text } = yield* render(name);
  const exists = yield* fs.exists(file);

  return yield* exists && (yield* fs.readFileString(file)) === text
    ? Effect.void
    : new ProtocolOutdated({ file });
});

const protocol = Command.make(
  "protocol",
  {
    write: Flag.Boolean("write").pipe(
      Flag.withDescription("Write the files"),
      Flag.withDefault(false)
    ),
  },
  ({ write: shouldWrite }) =>
    Effect.forEach(Record.keys(files), shouldWrite ? write : check, {
      concurrency: 1,
      discard: true,
    })
);

NodeRuntime.runMain(
  protocol.pipe(
    Command.run({ version: "0.0.0" }),
    Effect.provide(NodeServices.layer)
  )
);
