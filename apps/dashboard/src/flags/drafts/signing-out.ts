import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { AppRoute } from "../../routes.ts";
import { SignOut } from "../../session/sign-out.ts";
import { Drafts, DraftsMessage, hasDrafts } from "./drafts.ts";

const PlaceSchema = Schema.Literals(["menu", "page"]);

/**
 * What a page can ask for.
 *
 * - `Answered`: the server has ended the session, or it has not.
 * - `Closed`: the person wants to stay.
 * - `Confirmed`: the person signs out, also if they lose the drafts that the question was about.
 * - `Pressed`: the person wants to sign out, with the button at `place`.
 */
export const SigningOutMessage = UiSchema.TaggedEnum({
  Answered: { isDone: Schema.Boolean },
  Closed: {},
  Confirmed: {},
  Pressed: { place: PlaceSchema },
});

const signOut = SignOut.make().pipe(
  Command.map((isDone) => SigningOutMessage.Answered({ isDone }))
);

/**
 * Ends the session and opens the sign-in. Every button for it sends `Pressed`. The workspace asks
 * the person first if they lose drafts, and says so if it did not work. If there is a new
 * draft by then, the next try asks first.
 */
export const SigningOut = Component.define({
  message: SigningOutMessage,
  model: Schema.Struct({
    isRunning: Schema.Boolean,
    place: PlaceSchema,
    /** What the open question is about: the drafts that the person loses, or a sign-out that failed. It stays the same while the question is open. */
    question: Schema.Literals(["drafts", "failure"]),
    stage: Schema.Literals(["asking", "failed", "idle"]),
  }),
  name: "SigningOut",
  reads: { drafts: Drafts },
  restore: false,
  shares: {
    receives: ["Closed", "Confirmed", "Pressed"],
    value: ({ model }) => model,
  },
}).make({
  init: () => ({
    isRunning: false,
    place: "menu",
    question: "failure",
    stage: "idle",
  }),
  update: {
    Answered: (state, { isDone }) =>
      isDone
        ? state
            .evolve({ stage: "idle" })
            .send(Drafts, DraftsMessage.Forgot())
            .run(
              Router.Load.make({ href: AppRoute.SignIn.href() }).pipe(
                Command.asNoop
              )
            )
        : state.evolve({ isRunning: false, stage: "failed" }),
    Closed: (state) => state.evolve({ stage: "idle" }),
    Confirmed: (state) => {
      const { isRunning, question } = state.model;

      if (isRunning) {
        return state.model;
      }

      return question === "failure" && hasDrafts(state.reads.drafts)
        ? state.evolve({ question: "drafts", stage: "asking" })
        : state.evolve({ isRunning: true }).run(signOut);
    },
    Pressed: (state, { place }) => {
      if (state.model.isRunning) {
        return state.model;
      }

      return hasDrafts(state.reads.drafts)
        ? state.evolve({ place, question: "drafts", stage: "asking" })
        : state
            .evolve({ isRunning: true, question: "failure", place })
            .run(signOut);
    },
  },
});
