import { SegmentSchema } from "@louver/contracts/ruleset/segment";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Router from "effect/ui/Router";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { editDraft, putOnTop } from "#dashboard/flag-config/draft-edit.ts";
import { draftOf } from "#dashboard/flag-config/draft.ts";
import type { Draft } from "#dashboard/flag-config/draft.ts";
import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  configOfSegment,
  segmentOfConfig,
} from "#dashboard/flag-config/drafts/segment-config.ts";
import {
  loadedSegment,
  segmentVersions,
} from "#dashboard/flag-config/drafts/segment-versions.ts";
import { finish } from "#dashboard/flag-config/editable/config.ts";
import { targetsOf } from "#dashboard/flag-config/targets/lists.ts";
import { membership } from "#dashboard/flag-config/targets/membership.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { segmentOwner } from "#dashboard/segments/members/segment-owner.ts";
import { beta } from "#test/setup/louver/segments/known.ts";

import type { AnyTargetEditSchema, PersonSchema } from "./flag-config.ts";
import { contextFor, evaluateConfig } from "./flag-config.ts";
import { kiosk, production } from "./kiosk.ts";
import { english } from "./translators.ts";

const ListsSchema = Schema.Array(
  Schema.Struct({
    keys: Schema.Array(Schema.Literals(["ann", "bob", "cem"])).check(
      Schema.isMaxLength(3)
    ),
    kind: Schema.Literals(["organization", "user"]),
  })
).check(Schema.isMaxLength(4));

const RuleSchema = SegmentSchema.fields.rules.value;

export const AnySegmentSchema = Schema.Struct({
  excluded: ListsSchema,
  included: ListsSchema,
  rules: Schema.Array(RuleSchema).check(Schema.isMaxLength(3)),
});

const isOn = (...asked: Parameters<typeof evaluateConfig>) => {
  const evaluation = evaluateConfig(...asked);

  return evaluation.type === "served" && evaluation.variant === "on";
};

const serve = (variant: string) =>
  ({
    type: "variant",
    variant: variant === membership.included ? "on" : "off",
  }) as const;

const onFor = (segment: string) =>
  ({
    fallthrough: { type: "variant", variant: "off" },
    offVariant: "off",
    on: true,
    rules: [
      {
        conditions: [{ segment, negate: false, type: "segment" }],
        id: "r1",
        serve: { type: "variant", variant: "on" },
      },
    ],
    targets: [],
  }) satisfies FlagConfig;

const isMember = (segment: Segment, person: typeof PersonSchema.Type) =>
  isOn(onFor("beta"), contextFor(configOfSegment(segment), person), {
    beta: segment,
  });

const isIncluded = (config: FlagConfig, person: typeof PersonSchema.Type) =>
  isOn(
    {
      fallthrough: serve(membership.excluded),
      offVariant: serve(membership.excluded).variant,
      on: config.on,
      rules: Arr.map(config.rules, (rule) => ({
        ...rule,
        serve: serve(
          rule.serve.type === "variant" ? rule.serve.variant : "none"
        ),
      })),
      targets: Arr.map(config.targets, ({ keys, kind, variant }) => ({
        keys,
        kind,
        variant: serve(variant).variant,
      })),
    },
    contextFor(config, person)
  );

const planIs = (...plans: readonly string[]) => ({
  conditions: [
    {
      attribute: "plan",
      kind: "user",
      negate: false,
      test: { operator: "in", values: plans },
      type: "attribute",
    } as const,
  ],
});

export const withPlans = (...plans: readonly string[]) =>
  ({
    excluded: [],
    included: [],
    rules: Arr.map(plans, (plan) => planIs(plan)),
  }) satisfies Segment;

export const namesIn = ({ config }: ReturnType<typeof loadedSegment>) =>
  Arr.map(config.rules, ({ id }) => id);

/** What a page gets when it loads a segment, after it has seen `newest`. */
export const load = (
  segment: Segment,
  revision: number,
  newest?: ReturnType<typeof loadedSegment>
) =>
  loadedSegment(
    { config: segment, revision },
    { ...emptyEntry, newest: Option.fromUndefinedOr(newest) }
  );

/**
 * How a history that leaves out the `newer` versions of a segment knows the rules again: for each version, the
 * oldest first, the places that its rules had in the version before. Each of the `versions` is the plans of its rules.
 */
export const placesBefore = (
  versions: readonly (readonly string[])[],
  newer = 0
) => {
  const all = Arr.map(Arr.reverse(versions), (plans, index) => ({
    config: configOfSegment(withPlans(...plans)),
    revision: versions.length - index,
  }));

  const names = Arr.map(segmentVersions(Arr.drop(all, newer)), (version) =>
    namesIn(version)
  );

  return Arr.reverse(
    Arr.zipWith(names, Arr.drop(names, 1), (after, before) =>
      Arr.map(after, (name) =>
        Option.getOrNull(Arr.findFirstIndex(before, (known) => known === name))
      )
    )
  );
};

const owner = segmentOwner(english, beta);

/** What the editor has after edits of the lists of a segment, put on top of what others saved. */
export const editedOnTop = ({
  base,
  edits,
  theirs,
}: {
  readonly base: Segment;
  readonly edits: readonly (typeof AnyTargetEditSchema.Type)[];
  readonly theirs: Segment;
}) => {
  const before = configOfSegment(base);

  const mine = Arr.reduce(
    edits,
    draftOf({ config: before, revision: 1 }),
    (draft: Draft, edit) =>
      editDraft(
        draft,
        ConfigEdit.guards.AddedTargets(edit)
          ? {
              ...edit,
              variant:
                edit.variant === "on"
                  ? membership.included
                  : membership.excluded,
            }
          : edit,
        owner
      )
  );

  return finish(
    putOnTop(mine, { config: configOfSegment(theirs), revision: 2 }).config,
    before
  );
};

/** Whether a segment and the configuration that the editor has for it say the same about a person. */
export const answersFor = (
  config: FlagConfig,
  person: typeof PersonSchema.Type
) => {
  const segment = segmentOfConfig(config);

  return {
    editor: {
      isMember: isIncluded(config, person),
      targets: targetsOf(config),
    },
    server: {
      isMember: isMember(segment, person),
      targets: targetsOf(configOfSegment(segment)),
    },
  };
};

/** Opens a part of the first segment without a page load, like a link. */
export const goToBeta = (view?: "history") =>
  Effect.flatMap(Router.Router, (router) =>
    router.push(
      AppRoute.Segment({
        params: {
          projectKey: kiosk.key,
          segmentKey: beta.key,
        },
        search: view === undefined ? {} : { view },
      })
    )
  );

export const goToSegments = Effect.flatMap(Router.Router, (router) =>
  router.push(
    AppRoute.Segments({
      params: { projectKey: kiosk.key },
      search: { query: "" },
    })
  )
);

/** Changes something on the server, like somebody else in another browser. */
export const asSomebodyElse = <A, E>(
  change: (client: Effect.Success<typeof LouverClient>) => Effect.Effect<A, E>
) =>
  LouverClient.pipe(Effect.flatMap(change), Effect.provide(LouverClient.layer));

/** Deletes a segment on the server, like somebody else in another browser. */
export const deleteSegment = ({ id: segmentId }: Pick<typeof beta, "id">) =>
  asSomebodyElse((client) =>
    client["segments.delete"]({ segmentId, projectId: kiosk.id })
  );

/** Deletes the first segment on the server, like somebody else in another browser. */
export const deleteBeta = deleteSegment(beta);

/** Creates a segment on the server, like somebody else in another browser. */
export const createSegment = ({
  key,
  name,
}: Pick<typeof beta, "key" | "name">) =>
  asSomebodyElse((client) =>
    client["segments.create"]({
      key,
      name,
      description: DescriptionSchema.make(""),
      projectId: kiosk.id,
    })
  );

/** Deletes the first segment on the server and creates another one with its key, like somebody else in another browser. */
export const replaceBeta = Effect.andThen(
  deleteBeta,
  createSegment({ key: beta.key, name: NameSchema.make("Night owls") })
);

/** Saves the name and the description of the first segment on the server, like somebody else in another browser. */
export const describeBeta = (
  { description, name }: Readonly<Record<"description" | "name", string>>,
  expectedRevision = beta.revision
) =>
  asSomebodyElse((client) =>
    client["segments.update"]({
      expectedRevision,
      description: DescriptionSchema.make(description),
      name: NameSchema.make(name),
      projectId: kiosk.id,
      segmentId: beta.id,
    })
  );

/** Gives the first segment another name on the server, like somebody else in another browser. */
export const renameBeta = (name: string) =>
  describeBeta({ description: beta.description, name });

/** Saves who is in the first segment on the server, like somebody else in another browser. */
export const saveBeta = (config: Segment, expectedRevision = 1) =>
  asSomebodyElse((client) =>
    client["segments.saveConfig"]({
      config,
      expectedRevision,
      environmentId: production.id,
      projectId: kiosk.id,
      segmentId: beta.id,
    })
  );
