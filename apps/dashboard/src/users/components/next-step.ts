import type { EntityKey } from "@louver/contracts/key";
import { ProjectSchema } from "@louver/contracts/project/project";
import { IconButton } from "@louver/ui/button";
import { Panel } from "@louver/ui/panel";
import { TextLink } from "@louver/ui/text-link";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { ProjectPicker } from "#dashboard/projects/components/picker/project-picker.ts";
import {
  FindProjects,
  firstProjects,
  hasAllProjects,
} from "#dashboard/projects/queries/projects/find-projects.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import { InvitedSchema } from "#dashboard/users/changes/change.ts";

const Events = UiSchema.TaggedEnum({ Closed: {} });

const Message = UiSchema.TaggedEnum({
  PickedProject: { project: ProjectSchema },
  PressedClose: {},
});

const membersOf = (projectKey: EntityKey) =>
  AppRoute.Settings({ params: { projectKey }, search: { view: "members" } });

/** What comes after an invitation: a role in a project, with the way to the members of each one. Owners need no role. `page` is the address of the page, and a new one closes the list of the projects. It stays until the person closes it. */
export const NextStep = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "NextStep",
  props: Schema.Struct({ invited: InvitedSchema, page: Schema.String }),
  queries: { projects: { args: () => firstProjects, query: FindProjects } },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    PickedProject: (state, { project }) =>
      state.run(
        Router.push(AppRoute, membersOf(project.key)).pipe(Command.asNoop)
      ),
    PressedClose: (state) => state.emit(Events.Closed()),
  },
  view: (html) => {
    const { isOwner, person } = html.props.invited;
    const { i18n } = html.reads;
    const { name } = person;
    const texts = usersTexts(i18n);

    const everyProject = html.queries.projects.pipe(
      AsyncResult.value,
      Option.filter(hasAllProjects)
    );

    const links = (projects: readonly (typeof ProjectSchema.Type)[]) =>
      html.ul
        .class(
          "mt-2 flex flex-wrap gap-x-4 gap-y-1 pointer-coarse:gap-6 pointer-coarse:py-3"
        )
        .children(
          Arr.map(projects, ({ id, key, name: project }) =>
            html.li.key(id).children(
              TextLink(html, { href: AppRoute.print(membersOf(key)) })
                .class("inline-block font-semibold")
                .children(texts.text("invite.members", { project }))
            )
          )
        );

    const list = () =>
      html.div.class("mt-3 max-w-80").children(
        ProjectPicker(html, {
          key: "project",
          onEmit: {
            Picked: ({ project }) => Message.PickedProject({ project }),
          },
          props: {
            isAbove: false,
            label: texts.text("invite.projectFor", { name }),
            page: html.props.page,
          },
        })
      );

    return Panel(html)
      .class("mt-6 max-w-230 p-4 wrap-anywhere")
      .children(
        html.div.class("flex items-start gap-3").children(
          html.p.class("flex-1 font-semibold").children(
            texts.text(isOwner ? "invite.invitedOwner" : "invite.invited", {
              name,
            })
          ),
          IconButton(html, {
            icon: "close",
            label: texts.text("invite.close"),
            onPress: Message.PressedClose(),
          }).class("-my-1.5 -me-1.5")
        ),
        !isOwner && [
          html.p
            .class("mt-1 text-pretty text-soft")
            .children(texts.text("invite.nextStep", { name })),
          Option.match(everyProject, {
            onNone: list,
            onSome: ({ rows }) => links(rows),
          }),
        ]
      );
  },
});
