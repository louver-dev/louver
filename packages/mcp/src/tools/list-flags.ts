import { ProjectFlagSchema } from "@louver/contracts/flag/flag";
import { ListQuestionSchema } from "@louver/contracts/list/question";
import { wordsOf } from "@louver/contracts/list/search";
import { UserId } from "@louver/effect/id";
import { Management } from "@louver/effect/management";
import { Key } from "@louver/effect/text";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { findByKeyIn } from "#mcp/find-by-key.ts";
import { Refused, refuse } from "#mcp/refused.ts";

import { project } from "./fields.ts";
import { reads } from "./hints.ts";

const maxTags = 50;

const ListedFlag = Schema.Struct({
  ...Struct.pick(ProjectFlagSchema.fields, ["key", "name", "tags"]),
  onIn: Schema.Array(Key).annotate({
    description:
      "The keys of the environments in which the flag is on. It is off in all others.",
  }),
  createdAt: Schema.String.annotate({
    description: 'The day on which the flag was created, such as "2026-01-31".',
  }),
  configuredAt: Schema.optionalKey(Schema.String).annotateKey({
    description:
      "The day on which somebody last turned the flag on or off, or changed its targets, rules or fallthrough, in an environment that still exists. Missing if nobody did.",
  }),
  maintainerId: Schema.optionalKey(UserId).annotateKey({
    description: "Missing if nobody looks after the flag.",
  }),
  clientSide: Schema.optionalKey(Schema.Literal(true)).annotateKey({
    description: "True if browsers read the flag. Missing if only servers do.",
  }),
  hasDescription: Schema.optionalKey(Schema.Literal(false)).annotateKey({
    description: "False if the flag has no description. Missing if it has one.",
  }),
});

const FlagList = Schema.Struct({
  total: Schema.Natural.annotate({
    description:
      "How many flags the project has, or how many fit the search. It counts the flags of all pages.",
  }),
  note: Schema.optionalKey(Schema.String).annotateKey({
    description:
      "What to do next, if these are not all flags or if the search found nothing.",
  }),
  nextAfter: Schema.optionalKey(Key).annotateKey({
    description:
      "There are more pages. Pass this key as after to get the next one. On the last page, it is missing.",
  }),
  tags: Schema.Array(Schema.String).annotate({
    description:
      "The tags of all flags in the project, the most used first, at most 50.",
  }),
  flags: Schema.Array(ListedFlag),
});

const toolkit = Toolkit.make(
  Tool.make("list_flags", {
    description:
      "Finds flags of a project, sorted by key, at most 50 per call. Use it to find the key of a flag from words of its name or tags. If you know the key, call get_flag instead. As long as an answer has nextAfter, there are more flags: to answer a question about all flags, read every page. Each flag has the environments in which it is on (onIn), the day on which it was created (createdAt), and the day on which somebody last saved its configuration in an environment that still exists (configuredAt, missing if nobody did). Use these days to find flags that nobody changed for a long time. They are in UTC, and they do not show a new name, description, tags or variants: to check these for a flag that looks old, call audit_log with flag. Three more fields are only there if they are special: maintainerId if somebody looks after the flag, clientSide: true if browsers read it, and hasDescription: false if it has no description. To see the description, the variants or who gets which variant, call get_flag.",
    failure: Refused,
    parameters: Schema.Struct({
      after: Schema.optionalKey(Key).annotateKey({
        description:
          "Returns only flags that come later in the list. Pass nextAfter from the last answer, with the same search.",
      }),
      search: Schema.optionalKey(ListQuestionSchema.fields.query).annotateKey({
        description:
          'Returns only flags that have all of these words in their key, name or tags, for example "checkout payment". A part of a word is enough, and only the first 10 different words count. It does not search descriptions.',
      }),
      project,
    }),
    success: FlagList,
  }).annotateMerge(reads)
);

type FlagPage = Effect.Success<
  ReturnType<Management["Service"]["flags"]["page"]>
>;

const dayOf = Fn.flow(DateTime.fromDateUnsafe, DateTime.formatIsoDateUtc);

const listed = ({
  clientSide,
  configuredAt,
  createdAt,
  description,
  maintainerId,
  ...shown
}: FlagPage["flags"][number]) => {
  const configured =
    configuredAt === undefined ? {} : { configuredAt: dayOf(configuredAt) };

  const maintainer = maintainerId === null ? {} : { maintainerId };
  const browsers = clientSide ? { clientSide: true as const } : {};

  const undescribed = Str.isEmpty(description)
    ? { hasDescription: false as const }
    : {};

  return {
    ...shown,
    ...configured,
    createdAt: dayOf(createdAt),
    ...maintainer,
    ...browsers,
    ...undescribed,
  } satisfies typeof ListedFlag.Type;
};

const noteOn = ({ flags, nextAfter, total }: FlagPage, isSearch: boolean) => {
  if (isSearch && total === 0) {
    return {
      note: "No flag has all of these words in its key, name or tags. Before you say that a flag does not exist, try fewer or other words, or call list_flags without search.",
    };
  }

  if (flags.length === total) {
    return {};
  }

  const [fitting, sameSearch] = isSearch
    ? [" that fit the search", " with the same search"]
    : ["", ""];

  const shown = `These are ${flags.length} of ${total} flags${fitting}.`;

  return nextAfter === undefined
    ? {
        note: `${shown} This is the last page. If you did not read the pages before it, call list_flags without after${sameSearch}.`,
      }
    : {
        nextAfter,
        note: `${shown} There are more pages. For the next one, pass nextAfter as after${sameSearch}. To find one flag, pass words of its key, name or tags as search. Do not say that a flag does not exist before you searched for it or read all pages.`,
      };
};

const handlers = toolkit.toLayer(
  Effect.gen(function* () {
    const management = yield* Management;
    const { flags } = management;
    const { findProject } = findByKeyIn(management);

    return toolkit.of({
      list_flags: Effect.fnUntraced(function* ({
        project: projectKey,
        ...page
      }) {
        const { id: projectId } = yield* findProject(projectKey);

        const found = yield* flags
          .page({ ...page, projectId })
          .pipe(Effect.mapError(refuse(projectKey)));

        const isSearch = Arr.isArrayNonEmpty(wordsOf(page.search ?? ""));

        return {
          ...noteOn(found, isSearch),
          flags: Arr.map(found.flags, (one) => listed(one)),
          tags: Arr.take(found.tags, maxTags),
          total: found.total,
        };
      }),
    });
  })
);

/** @stability unstable */
export const listFlagsTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
