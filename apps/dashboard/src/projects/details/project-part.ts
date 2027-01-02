import { ProjectSchema } from "@louver/contracts/project/project";
import { CopyText } from "@louver/ui/copy-text";
import { KeepFocus } from "@louver/ui/keep-focus";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";

import { copyTexts } from "#dashboard/components/copy/copy-texts.ts";
import { PagePart } from "#dashboard/components/page-state/page-part.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { DeleteProject } from "./delete-project.ts";
import { RenameProject } from "./rename-project.ts";

/**
 * The name and the key of a project, and the button that deletes it. The `contents` stand in the
 * question before that and say what goes away with the project.
 */
export const ProjectPart = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "ProjectPart",
  props: Schema.Struct({ canManage: Schema.Boolean, project: ProjectSchema }),
  reads: { i18n: Texts },
  slots: ["contents"],
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { canManage, project } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    return html.div
      .onMount(KeepFocus({ next: "h2" }))
      .class("mt-6")
      .children(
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
