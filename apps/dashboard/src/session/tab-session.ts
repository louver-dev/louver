import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

const { id: userId } = UserSchema.fields;

/** Who is signed in. `Silence` means that the server did not say it. */
export const Answer = UiSchema.TaggedEnum({
  Nobody: {},
  Silence: {},
  Somebody: { userId },
});

/**
 * What a tab can hear about its session.
 *
 * - `Answered`: the answer to the question who is signed in.
 * - `Moved`: another page of the workspace shows. `isBack` says that the person was outside of it, for example at the sign-in.
 * - `Refreshed`: the tab loaded the user again without a question.
 * - `Refused`: the server refused a request, because the session is over or belongs to somebody else.
 */
export const TabNews = UiSchema.TaggedEnum({
  Answered: { answer: Answer },
  Moved: { isBack: Schema.Boolean },
  Refreshed: { answer: Answer },
  Refused: {},
});

/**
 * What a tab knows about its session. It shows the data of `userId` only while it is `signedIn`.
 *
 * - `asking`: it has asked who is signed in.
 * - `changed`: somebody else is signed in, so the page has to load again.
 * - `over`: nobody is signed in, so the sign-in has to open.
 * - `silent`: the server did not answer. The person can try again.
 */
export const TabSessionSchema = Schema.Struct({
  stage: Schema.Literals(["asking", "changed", "over", "signedIn", "silent"]),
  userId: Schema.Option(userId),
});

type TabSession = typeof TabSessionSchema.Type;

/** A new tab. It gets to know its user with the first `Refreshed`. */
export const newTab = {
  stage: "signedIn",
  userId: Option.none(),
} satisfies typeof TabSessionSchema.Type;

const at = (tab: TabSession, stage: TabSession["stage"]) =>
  Option.some<TabSession>({ ...tab, stage });

const believe = (tab: TabSession, answer: typeof Answer.Type) =>
  Answer.match(answer, {
    Nobody: () => at(tab, "over"),
    Silence: () => at(tab, "silent"),
    Somebody: ({ userId: signedIn }) =>
      Option.exists(tab.userId, (known) => known !== signedIn)
        ? at(tab, "changed")
        : at({ ...tab, userId: Option.some(signedIn) }, "signedIn"),
  });

const isLeaving = ({ stage }: TabSession) =>
  stage === "over" || stage === "changed";

/**
 * What the tab knows after the `news`, or nothing if they do not matter to it. When the stage is
 * `asking`, ask who is signed in, also if the tab has asked before.
 */
export const hearNews = (
  tab: typeof TabSessionSchema.Type,
  news: typeof TabNews.Type
) =>
  TabNews.match(news, {
    Answered: ({ answer }) =>
      isLeaving(tab) ? Option.none() : believe(tab, answer),
    Moved: ({ isBack }) =>
      isBack || tab.stage === "over" ? at(tab, "asking") : Option.none(),
    Refreshed: ({ answer }) =>
      isLeaving(tab) || tab.stage === "asking"
        ? Option.none()
        : believe(tab, answer),
    Refused: () => (isLeaving(tab) ? Option.none() : at(tab, "asking")),
  });
