import { CopyText } from "@louver/ui/copy-text";
import { Messages } from "@louver/ui/messages";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import {
  ServerErrorSchema,
  hearServerErrors,
} from "#dashboard/api/server-error-news.ts";
import { copyTexts } from "#dashboard/components/copy/copy-texts.ts";
import { AppRoute } from "#dashboard/routes.ts";
import {
  MissedSchema,
  NewsSchema,
  TabEvent,
  hearTab,
} from "#dashboard/session/tab-events.ts";
import { unseenTexts } from "#dashboard/texts/areas/unseen/unseen-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  AskedAgain: {},
  HeardNews: { news: NewsSchema },
  RequestedClose: { key: Schema.String },
});

const hearMissed = hearTab(Schema.is(MissedSchema), (news) =>
  Message.HeardNews({ news })
);

const hearErrors = hearServerErrors(
  Option.match({
    onNone: () => Message.AskedAgain(),
    onSome: (news) => Message.HeardNews({ news }),
  })
);

const isServerError = Schema.is(ServerErrorSchema);

const keyOf = (news: typeof NewsSchema.Type) =>
  TabEvent.guards.Unseen(news)
    ? `${news.thing} ${news.isKept} ${news.name}`
    : news._tag;

const NoticeSchema = Schema.Struct({
  isOpen: Schema.Boolean,
  news: NewsSchema,
});

const withNews = (
  all: readonly (typeof NoticeSchema.Type)[],
  news: typeof NewsSchema.Type
) => [
  ...Arr.filter(all, (one) => keyOf(one.news) !== keyOf(news)),
  NoticeSchema.make({ isOpen: true, news }),
];

const textOf = (news: typeof NewsSchema.Type) => {
  if (!TabEvent.guards.Unseen(news)) {
    return {
      key: TabEvent.guards.Unsaved(news) ? "unsaved" : "serverError",
      name: "",
    } as const;
  }

  const { isKept, name, thing } = news;

  return isKept && (thing === "sdkKey" || thing === "token")
    ? ({ name, key: `${thing}Kept` } as const)
    : ({ name, key: thing } as const);
};

/**
 * Says in a corner of the window what the page does not show: a server error, and what the person did not see because they left too early. Each message stays until they close it.
 *
 * The same news shows only once, and of several server errors the last one. A page that keeps asking for its data does not change the ID, and does not bring back a message that the person closed, until the person tries again or opens another page. A failed change always shows its ID.
 */
export const UnseenNotice = Html.component({
  message: Message,
  model: Schema.Struct({
    all: Schema.Array(NoticeSchema),
    hasServerError: Schema.Boolean,
  }),
  name: "UnseenNotice",
  props: Schema.Struct({ route: AppRoute }),
  reads: { i18n: Texts },
}).make({
  init: () => ({ all: [], hasServerError: false }),
  onPropsChange: ({ route }, previous) =>
    Equal.equals(route, previous.route) ? undefined : Message.AskedAgain(),
  subscriptions: () => [hearMissed, hearErrors],
  update: {
    AskedAgain: (state) => state.evolve({ hasServerError: false }),
    HeardNews: (state, { news }) => {
      const isError = isServerError(news);

      return isError && !news.isChange && state.model.hasServerError
        ? state.model
        : state.evolve({
            all: (all) => withNews(all, news),
            hasServerError: (hasServerError) => hasServerError || isError,
          });
    },
    RequestedClose: (state, { key }) =>
      state.evolve({
        all: Arr.map((one) =>
          keyOf(one.news) === key ? { ...one, isOpen: false } : one
        ),
      }),
  },
  view: (html, { all }) => {
    const { i18n } = html.reads;
    const { text } = unseenTexts(i18n);

    return Messages(html, {
      close: text("close"),
      label: text("label"),
      messages: Arr.map(all, ({ isOpen, news }) => {
        const { key, name } = textOf(news);

        return {
          isOpen,
          details: isServerError(news)
            ? html.div.class("mt-1.5 font-mono text-sm").children(
                CopyText(html, {
                  props: { texts: copyTexts(i18n), value: news.requestId },
                })
              )
            : undefined,
          id: keyOf(news),
          text: text(key, { name }),
        };
      }),
      onClose: (key) => Message.RequestedClose({ key }),
    });
  },
});
