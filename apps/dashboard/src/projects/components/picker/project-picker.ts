import { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { shownIn } from "#dashboard/projects/queries/paged/loaded.ts";
import type { RowsModel } from "#dashboard/projects/queries/paged/rows.ts";
import {
  FindProjects,
  firstProjects,
} from "#dashboard/projects/queries/projects/find-projects.ts";
import { projectsTexts } from "#dashboard/texts/areas/projects/projects-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { AskFirst } from "./ask-first.ts";
import { countWords } from "./count-words.ts";
import { foundRows, pickerRows } from "./found-rows.ts";
import type { PickerRowSchema } from "./found-rows.ts";
import { PickerLookSchema } from "./look.ts";
import { SearchPicker, listEvents } from "./search-picker.ts";

const Events = UiSchema.TaggedEnum({ Picked: { project: ProjectSchema } });

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  AskedFirst: { project: ProjectSchema },
  ChangedPage: {},
  Closed: {},
  LeftField: {},
  Opened: {},
  Picked: { id: Schema.String },
  Searched: { query: Schema.String },
  WaitedLong: {},
  WantedMore: {},
});

const RefreshProjects = loadAgain("projects/RefreshProjects", FindProjects);

const projects = pickerRows({
  query: FindProjects,
  questionOf: (_page: { readonly model: RowsModel }, query) => ({ query }),
});

const closed = {
  ...projects.closed,
  asked: Option.none(),
  held: firstProjects,
};

const rowOf = ({ id, key, name }: typeof ProjectSchema.Type) =>
  ({
    label: name,
    note: key,
    value: id,
  }) satisfies typeof PickerRowSchema.Type;

const ProjectPickerNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    ...projects.model,
    asked: Schema.Option(ProjectSchema),
  }),
  name: "ProjectPicker",
  props: Schema.Struct({
    isAbove: Schema.Boolean,
    label: Schema.String,
    look: Schema.optional(PickerLookSchema),
    page: Schema.String,
    project: Schema.optional(ProjectSchema),
  }),
  queries: projects.queries(() => Message.ArrivedAnswer()),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => closed,
  onPropsChange: ({ page }, previous) =>
    page === previous.page ? undefined : Message.ChangedPage(),
  update: {
    ArrivedAnswer: (state) => state.evolve(projects.heard(state)),
    AskedFirst: (state, { project }) =>
      state.set(closed).emit(Events.Picked({ project })),
    ChangedPage: (state) => state.set(closed).run(Command.interrupt(AskFirst)),
    Closed: (state) => state.set(closed),
    LeftField: (state) => state.run(Command.interrupt(AskFirst)),
    Opened: (state) => state.evolve({ isShown: true }),
    Picked: (state, { id }) => {
      const { project } = state.props;

      const rows = shownIn(state.queries).pipe(
        Option.match({ onNone: () => [], onSome: (page) => page.rows })
      );

      return Arr.findFirst(
        project === undefined ? rows : [project, ...rows],
        (row) => row.id === id
      ).pipe(
        Option.match({
          onNone: () => state.model,
          onSome: (picked) =>
            state
              .evolve({ asked: Option.some(picked) })
              .run(
                AskFirst.make({ project: picked }).pipe(
                  Command.map(() => Message.AskedFirst({ project: picked }))
                )
              ),
        })
      );
    },
    Searched: (state, { query }) =>
      state
        .evolve(projects.searched(state, query))
        .run(Command.interrupt(AskFirst)),
    WaitedLong: (state) => state.run(RefreshProjects.make()),
    WantedMore: (state) =>
      AsyncResult.isSuccess(state.queries.current)
        ? state.evolve(projects.more(state))
        : state.model,
  },
  view: (html, { asked, isShown, query }) => {
    const { isAbove, label, look, project } = html.props;
    const { i18n } = html.reads;
    const { text } = projectsTexts(i18n);
    const picked = project && rowOf(project);

    const busy = asked.pipe(
      Option.filter(() => html.isRunning(AskFirst)),
      Option.map(({ id, name }) => ({
        label: text("opening", { project: name }),
        value: id,
      })),
      Option.getOrUndefined
    );

    return html.div.class("contents").children(
      SearchPicker(html, {
        key: "picker",
        onEmit: {
          ...listEvents(Message),
          Picked: ({ value }) => Message.Picked({ id: value }),
          Searched: (search) => Message.Searched(search),
          WantedMore: () => Message.WantedMore(),
        },
        props: {
          busy,
          isShown,
          label,
          look,
          picked,
          query,
          found: foundRows({
            i18n,
            query,
            rowOf,
            loaded: html.queries,
            top: isAbove && picked !== undefined ? [picked] : [],
            words: {
              ...countWords(text),
              noHits: (searched) => text("noHits", { query: searched }),
              none: text("none"),
            },
          }),
          isLabelHidden: true,
          isNext: false,
          placeholder: text("choose"),
          searchLabel: text("search"),
          staysOpen: true,
        },
      }),
      RetriedSearch(html, {
        onRetry: Message.WaitedLong(),
        results: [html.queries.current],
      })
    );
  },
});

/**
 * A list of all projects that the person can see, with a search on the server. It starts with the
 * first projects, which every page has anyway, and loads more when it opens. `project` is the one that
 * is picked now. With `isAbove`, it stands above the others while nobody types. The list closes when
 * the `page` changes.
 *
 * `Picked` can come up to a second after the person picked a project, because the server says first
 * whether it is still there. Until then the list stays open, and the person can pick another one or
 * close it, which takes the choice back.
 */
export const ProjectPicker = ProjectPickerNoDeps.pipe(
  Component.provide(AskFirst.layer)
);
