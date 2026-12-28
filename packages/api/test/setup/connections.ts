import { validRuleset } from "@louver/contracts/test-arbitraries";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Arbitrary from "effect/Arbitrary";
import * as Arr from "effect/Array";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

const ExampleSchema = Schema.Literals(["first", "second", "third"]);

const VersionSchema = Schema.Struct({
  beta: ExampleSchema,
  extra: Schema.NullOr(ExampleSchema),
  flags: Schema.Record(
    Schema.Literals(["0", "a", "b", "constructor", "toString"]),
    Schema.NullOr(
      Schema.Struct({ clientSide: Schema.Boolean, example: ExampleSchema })
    )
  ),
  version: Schema.Natural,
});

const few = Schema.isMaxLength(6);

/** The rulesets that one reader gets on each of its connections. Between two of them, any number of flags and segments can be new, changed or gone, as for a slow reader that misses some versions. Like on the server, a flag that did not change is the same object as before. */
export const anyConnections = Arbitrary.all({
  drafts: Arbitrary.schema(
    Schema.Array(Schema.Array(VersionSchema).check(few)).check(few)
  ),
  examples: Arbitrary.all({
    first: validRuleset,
    second: validRuleset,
    third: validRuleset,
  }),
}).pipe(
  Arbitrary.map(({ drafts, examples }) => {
    const flagsOf = Record.map(examples, ({ flags: { checkout } }) => ({
      ofBrowsers: { ...checkout, clientSide: true },
      ofServers: { ...checkout, clientSide: false },
    }));

    const toRuleset = ({
      beta,
      extra,
      flags,
      version,
    }: typeof VersionSchema.Type) => {
      const { staff } = examples.first.segments;
      const used = { beta: examples[beta].segments.beta, staff };

      return {
        flags: Record.fromEntries(
          Arr.flatMap(Record.toEntries(flags), ([key, pick]) =>
            pick === null
              ? []
              : [
                  [
                    key,
                    flagsOf[pick.example][
                      pick.clientSide ? "ofBrowsers" : "ofServers"
                    ],
                  ] as const,
                ]
          )
        ),
        segments:
          extra === null
            ? used
            : { ...used, extra: examples[extra].segments.staff },
        version,
      } satisfies Ruleset;
    };

    return Arr.map(drafts, (versions) =>
      Arr.map(versions, (version) => toRuleset(version))
    );
  })
);
