import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";

import { AppRoute } from "../../routes.ts";
import { usersTexts } from "../../texts/areas/users/users-texts.ts";
import type { Translator } from "../../texts/i18n.ts";

/** What comes after an invitation: a role in a project, with a link to the members of each one. Owners need no role. */
export const NextStep = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly invited: { readonly isOwner: boolean; readonly name: string };
    readonly projects: AsyncResult.AsyncResult<
      readonly (typeof ProjectSchema.Type)[],
      unknown
    >;
  }
) => {
  const { i18n, invited } = options;
  const { isOwner, name } = invited;
  const texts = usersTexts(i18n);

  const projects = AsyncResult.value(options.projects).pipe(
    Option.getOrElse(() => [])
  );

  return html.section
    .class(
      "mt-6 max-w-230 rounded-lg border border-line bg-panel p-4 wrap-anywhere"
    )
    .children(
      html.p.class("font-semibold").children(
        texts.text(isOwner ? "invite.invitedOwner" : "invite.invited", {
          name,
        })
      ),
      !isOwner && [
        html.p
          .class("mt-1 text-pretty text-soft")
          .children(texts.text("invite.nextStep", { name })),
        html.ul.class("mt-2 flex flex-wrap gap-x-4 gap-y-1").children(
          Arr.map(projects, ({ id, key, name: project }) =>
            html.li.key(id).children(
              html.a
                .attr(
                  "href",
                  AppRoute.Settings.href({
                    params: { projectKey: key },
                    search: { view: "members" },
                  })
                )
                .class(
                  "font-semibold underline decoration-edge underline-offset-3 hover:decoration-ink pointer-coarse:inline-block pointer-coarse:py-2.5"
                )
                .children(texts.text("invite.members", { project }))
            )
          )
        ),
      ]
    );
};
