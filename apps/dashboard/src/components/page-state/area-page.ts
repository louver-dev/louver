import { UserSchema } from "@louver/contracts/user/user";
import * as Num from "effect/Number";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type * as View from "effect/ui/View";

import { Page } from "#dashboard/components/page.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { guardedSection } from "./guarded-section.ts";

const Message = UiSchema.TaggedEnum({ PressedRetry: {} });

/**
 * A page with a title, a sentence below it, and one section. If the section fails, the page stays
 * and offers to try again.
 */
export const areaPage = <R>(options: {
  readonly name: string;
  /** `user` is signed in. */
  readonly section: <M>(
    html: Html.H<M>,
    user: typeof UserSchema.Type
  ) => View.Child<M, R>;
  readonly texts: (i18n: Translator) => {
    readonly text: (key: "lead" | "title") => string;
  };
}) =>
  Html.component({
    message: Message,
    model: Schema.Struct({ attempt: Schema.Natural }),
    name: options.name,
    props: Schema.Struct({ user: UserSchema }),
    reads: { i18n: Texts },
  }).make({
    head: ({ reads }) => [Head.title(options.texts(reads.i18n).text("title"))],
    init: () => ({ attempt: 0 }),
    update: {
      PressedRetry: (state) => state.evolve({ attempt: Num.increment }),
    },
    view: (html, { attempt }) => {
      const texts = options.texts(html.reads.i18n);

      return Page(html, {
        children: [
          html.p
            .class("max-w-[68ch] text-pretty text-soft")
            .children(texts.text("lead")),
          guardedSection(html, options.section(html, html.props.user), {
            attempt,
            onRetry: Message.PressedRetry(),
          }),
        ],
        title: texts.text("title"),
      });
    },
  });
