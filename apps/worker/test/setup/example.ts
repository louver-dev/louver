import { FlagDetailsSchema } from "@louver/contracts/flag/flag";
import { nobody } from "@louver/contracts/flag/maintainer";
import { EntityKeySchema } from "@louver/contracts/key";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { SegmentDetailsSchema } from "@louver/contracts/segment/segment";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { setUpOwner } from "./app.ts";
import shop from "./example.json" with { type: "json" };

const named = { key: EntityKeySchema, name: NameSchema };

const ServedSchema = Schema.Struct({
  hasRules: Schema.optionalKey(Schema.Boolean),
  hasTargets: Schema.optionalKey(Schema.Boolean),
  isOff: Schema.optionalKey(Schema.Boolean),
  segment: Schema.optionalKey(EntityKeySchema),
  shares: Schema.Record(Schema.String, Schema.Finite),
});

const decode = Schema.decodeUnknownEffect(
  Schema.Struct({
    environments: Schema.Array(Schema.Struct(named)),
    flags: Schema.Array(
      Schema.Struct({
        ...named,
        ...Struct.pick(FlagDetailsSchema.fields, ["description", "tags"]),
        maintainer: Schema.optionalKey(EmailSchema),
        serves: Schema.Record(Schema.String, ServedSchema),
        variants: Schema.String.pipe(Schema.NonEmptyArray, Schema.optionalKey),
      })
    ),
    people: Schema.Array(
      Schema.Struct({
        email: EmailSchema,
        name: NameSchema,
        role: ProjectRoleSchema,
      })
    ),
    segments: Schema.Array(
      Schema.Struct({
        ...named,
        ...SegmentDetailsSchema.fields,
        environments: Schema.Array(EntityKeySchema),
        excluded: Schema.Array(Schema.String),
        included: Schema.Array(Schema.String),
        rules: Schema.Record(Schema.String, Schema.Array(Schema.String)),
      })
    ),
  })
);

const onAndOff: readonly [string, ...string[]] = ["on", "off"];

const weightOfPercent = 1000;

const configOf = (
  {
    hasRules = false,
    hasTargets = false,
    isOff = false,
    segment,
    shares,
  }: typeof ServedSchema.Type,
  { off, on }: { readonly off: string; readonly on: string }
) => {
  const split = Arr.map(Record.toEntries(shares), ([variant, percent]) => ({
    variant,
    weight: Math.round(percent * weightOfPercent),
  }));

  const serveOn = { type: "variant", variant: on } as const;

  return {
    fallthrough: { split, kind: "user", type: "rollout" } as const,
    offVariant: off,
    on: !isOff,
    rules: [
      ...(hasRules
        ? [
            {
              conditions: [
                {
                  attribute: "country",
                  kind: "user",
                  negate: false,
                  test: { operator: "in", values: ["DE", "AT"] },
                  type: "attribute",
                } as const,
              ],
              id: "region",
              serve: serveOn,
            },
          ]
        : []),
      ...(segment === undefined
        ? []
        : [
            {
              conditions: [
                { segment, negate: false, type: "segment" } as const,
              ],
              id: "segment",
              serve: serveOn,
            },
          ]),
    ],
    targets: hasTargets ? [{ keys: ["mira"], kind: "user", variant: on }] : [],
  };
};

const keysOf = (keys: readonly string[]) =>
  Arr.isReadonlyArrayNonEmpty(keys) ? [{ keys, kind: "user" }] : [];

const membersOf = ({
  excluded,
  included,
  rules,
}: Pick<
  Effect.Success<ReturnType<typeof decode>>["segments"][number],
  "excluded" | "included" | "rules"
>) => ({
  excluded: keysOf(excluded),
  included: keysOf(included),
  rules: Arr.map(Record.toEntries(rules), ([attribute, values]) => ({
    conditions: [
      {
        attribute,
        kind: "user",
        negate: false,
        test: { operator: "in", values },
        type: "attribute",
      } as const,
    ],
  })),
});

/**
 * Fills a new installation with its first user and the project of the shop Kiosk with its
 * environments, people, segments and flags. The flags show every state, and some of them have no
 * maintainer, no tag, or a long name. One segment is empty, and no flag uses it.
 *
 * - `moreFlags` adds that many flags without a configuration. Their long names begin with "Part 1", "Part 2" and so on, and every second one has the tag "Basket".
 * - `moreProjects` adds that many empty projects: "Branch 1", "Branch 2" and so on.
 */
export const addExample = Effect.fnUntraced(function* (
  app: Parameters<typeof setUpOwner>[0],
  {
    moreFlags = 0,
    moreProjects = 0,
  }: { readonly moreFlags?: number; readonly moreProjects?: number } = {}
) {
  const { rpc } = yield* setUpOwner(app);
  const { environments, flags, people, segments } = yield* decode(shop);

  const { id: projectId } = yield* rpc("projects.create", {
    key: EntityKeySchema.make("kiosk"),
    name: NameSchema.make("Kiosk"),
  });

  yield* Effect.forEach(
    Array.from({ length: moreProjects }, (_, index) => index + 1),
    (number) =>
      rpc("projects.create", {
        key: EntityKeySchema.make(`branch-${number}`),
        name: NameSchema.make(`Branch ${number}`),
      }),
    { concurrency: 1, discard: true }
  );

  const created = yield* Effect.forEach(
    environments,
    (environment) => rpc("environments.create", { ...environment, projectId }),
    { concurrency: 1 }
  );

  const users = yield* Effect.forEach(
    people,
    Effect.fnUntraced(function* ({ role, ...person }) {
      const { user } = yield* rpc("users.create", {
        ...person,
        language: "en",
        owner: false,
      });

      yield* rpc("members.set", { projectId, role, userId: user.id });

      return user;
    }),
    { concurrency: 1 }
  );

  yield* Effect.forEach(
    segments,
    Effect.fnUntraced(function* ({
      environments: keys,
      excluded,
      included,
      rules,
      ...details
    }) {
      const { id: segmentId } = yield* rpc("segments.create", {
        ...details,
        projectId,
      });

      yield* Effect.forEach(
        Arr.filter(created, ({ key }) => Arr.contains(keys, key)),
        ({ id: environmentId }) =>
          rpc("segments.saveConfig", {
            environmentId,
            projectId,
            segmentId,
            config: membersOf({ excluded, included, rules }),
            expectedRevision: 0,
          }),
        { concurrency: 1 }
      );
    }),
    { concurrency: 1 }
  );

  const parts = Array.from({ length: moreFlags }, (_, index) => {
    const part: (typeof flags)[number] = {
      description: DescriptionSchema.make(""),
      key: EntityKeySchema.make(`part-${index + 1}`),
      name: NameSchema.make(
        `Part ${index + 1} of the new checkout that keeps the basket of a customer for the next visit`
      ),
      serves: {},
      tags: index % 2 === 0 ? ["Basket"] : [],
    };

    return part;
  });

  yield* Effect.forEach(
    [...flags, ...parts],
    Effect.fnUntraced(function* ({
      maintainer,
      serves,
      variants: ids = onAndOff,
      ...details
    }) {
      const defaultVariants = {
        off: Arr.lastNonEmpty(ids),
        on: Arr.headNonEmpty(ids),
      };

      const { id: flagId } = yield* rpc("flags.create", {
        ...details,
        defaultVariants,
        projectId,
        clientSide: true,
        maintainerId: Arr.findFirst(
          users,
          ({ email }) => email === maintainer
        ).pipe(
          Option.map(({ id }) => id),
          Option.getOrElse(() => nobody)
        ),
        variants: Arr.map(ids, (id) => ({
          id,
          value: ids === onAndOff ? id === "on" : id,
        })),
      });

      yield* Effect.forEach(
        created,
        ({ id: environmentId, key }) =>
          Record.get(serves, key).pipe(
            Option.map((served) =>
              rpc("flags.saveConfig", {
                environmentId,
                flagId,
                projectId,
                config: configOf(served, defaultVariants),
                expectedRevision: 0,
              })
            ),
            Option.getOrElse(() => Effect.void)
          ),
        { concurrency: 1 }
      );
    }),
    { concurrency: 1 }
  );
});
