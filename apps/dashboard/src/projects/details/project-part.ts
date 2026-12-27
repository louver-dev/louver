import { ProjectSchema } from "@louver/contracts/project/project";
import { CopyText } from "@louver/ui/copy-text";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { copyTexts } from "../../components/copy/copy-texts.ts";
import { PagePart } from "../../components/page-state/page-part.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { whenRightsGo } from "../changes/change-news.ts";
import { DeleteProject } from "./delete-project.ts";
import { RenameProject } from "./rename-project.ts";

const Events = UiSchema.TaggedEnum({ DeletedProject: {} });

const Message = UiSchema.TaggedEnum({ DeletedProject: {}, LostRights: {} });

const NameTitle = Html.ref("ProjectNameTitle", "h2");

/**
 * The name and the key of a project, and the button that deletes it. The `contents` stand in the
 * question before that and say what goes away with the project.
 */
export const ProjectPart = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "ProjectPart",
  props: Schema.Struct({ canManage: Schema.Boolean, project: ProjectSchema }),
  reads: { i18n: Texts },
  slots: ["contents"],
}).make({
  init: () => ({}),
  onPropsChange: whenRightsGo(() => Message.LostRights()),
  update: {
    DeletedProject: (state) => state.emit(Events.DeletedProject()),
    LostRights: (state) =>
      state.run(HtmlCommand.focus(NameTitle, () => Component.noop)),
  },
  view: (html) => {
    const { canManage, project } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    return html.div.class("mt-6").children(
      PagePart(html, {
        children: [
          canManage
            ? RenameProject(html, {
                props: { labelledBy: "project-name", project },
              })
            : html.p.class("wrap-anywhere").children(project.name),
        ],
        id: "project-name",
        title: texts.text("project.nameTitle"),
        titleRef: NameTitle,
      }),
      PagePart(html, {
        children: [
          CopyText(html, {
            props: { texts: copyTexts(i18n), value: project.key },
          }),
        ],
        id: "project-key",
        lead: texts.text("project.keyLead"),
        title: texts.text("project.keyTitle"),
      }),
      canManage &&
        PagePart(html, {
          children: [
            DeleteProject(html, {
              onEmit: { DeletedProject: () => Message.DeletedProject() },
              props: { project },
              slots: { contents: html.slots.contents },
            }),
          ],
          id: "project-removal",
          lead: texts.text("project.removalLead"),
          title: texts.text("project.removalTitle"),
        })
    );
  },
});
