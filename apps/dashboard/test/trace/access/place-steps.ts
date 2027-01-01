import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { leaveFor } from "#test/setup/away.ts";
import type { openApp } from "#test/setup/browser.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { openProjects, projectIn } from "#test/setup/pages/project-list.ts";

const { label, role } = HtmlLocator;

/** Where each place is that the person can go to. */
export const addresses = {
  Away: "/nowhere",
  Inside: "/projects/kiosk/flags",
  Leaving: "/projects/kiosk/settings?view=project",
  Other: "/projects/arcade-1/settings",
  Profile: "/profile",
};

/** A place that the model knows. */
export type Place = keyof typeof addresses;

/** What the steps have to see of the world. */
export interface SeenPlace {
  readonly allowed: boolean;
  readonly hasMenu: boolean;
  readonly places: Arr.NonEmptyReadonlyArray<Place>;
  readonly view: string;
}

const goBack = Router.Router.pipe(
  Effect.flatMap((router) => router.back),
  Effect.andThen(TestHost.settle)
);

const expectAddress = (address: string) =>
  Router.Router.pipe(
    Effect.map((router) => router.location().url),
    Effect.filterOrFail((opened) => opened === address)
  );

/** A step that runs only if it `isPossible` now. */
export const when = <E>(
  isPossible: boolean,
  run: Effect.Effect<unknown, E, TestHost.TestHost | Router.Router>
) => (isPossible ? Option.some({ args: [], run }) : Option.none());

const confirm = Locator.inside(role("dialog"), button("Delete project"));

/** Runs what ends the question for the first projects. If the person had given the project up, the tab then opens the first one of the others. */
export const goOn = (
  places: Ref.Ref<Arr.NonEmptyArray<Place>>,
  run: Effect.Effect<unknown, never, TestHost.TestHost | Router.Router>
) =>
  Effect.gen(function* () {
    const [place] = yield* Ref.get(places);

    yield* run;

    yield* TestHost.settle;

    yield* Effect.when(
      expectAddress("/projects/arcade-1/flags").pipe(
        Effect.andThen(leaveFor(addresses.Other)),
        Effect.andThen(Ref.update(places, Arr.prepend<Place>("Other")))
      ),
      Effect.sync(() => place === "Leaving")
    );
  });

/** The steps with which the person goes from place to place. */
export const placeSteps = ({
  allowed,
  app,
  isOld,
  places,
}: {
  readonly allowed: Ref.Ref<boolean>;
  readonly app: Effect.Success<typeof openApp>;
  readonly isOld: Ref.Ref<boolean>;
  readonly places: Ref.Ref<Arr.NonEmptyArray<Place>>;
}) => {
  const moveTo = <E>(
    place: Place,
    run: Effect.Effect<unknown, E, TestHost.TestHost | Router.Router>
  ) => Effect.andThen(run, Ref.update(places, Arr.prepend(place)));

  const leaveTo =
    (place: Exclude<Place, "Inside" | "Leaving">) =>
    ({ places: [now] }: SeenPlace) =>
      now === place || now === "Away" || now === "Leaving"
        ? Option.none()
        : Option.some({
            args: [place],
            run: moveTo(place, leaveFor(addresses[place])),
          });

  return {
    enter: ({ places: [now] }: SeenPlace) =>
      when(
        now !== "Inside" && now !== "Leaving",
        moveTo("Inside", leaveFor(addresses.Inside))
      ),
    "enter back": ({ places: [now, before] }: SeenPlace) =>
      when(
        now !== "Inside" && now !== "Leaving" && before === "Inside",
        moveTo("Inside", goBack)
      ),
    "enter from the menu": ({ hasMenu, places: [now] }: SeenPlace) =>
      when(
        now === "Other" && hasMenu,
        openProjects(app).pipe(
          Effect.andThen(app.click(projectIn(/^Kiosk /u))),
          Effect.andThen(TestClock.adjust("1 second")),
          Effect.andThen(expectAddress("/projects/kiosk/settings")),
          Effect.andThen(leaveFor(addresses.Inside)),
          Effect.orDie,
          (run) => moveTo("Inside", run)
        )
      ),
    giveUp: ({ allowed: isAllowed, view }: SeenPlace) =>
      when(
        isAllowed && view === "Page",
        leaveFor(addresses.Leaving).pipe(
          Effect.andThen(app.click(button("Delete project"))),
          Effect.andThen(app.type(label("Enter kiosk to delete it"), "kiosk")),
          Effect.andThen(app.click(confirm)),
          Effect.andThen(Ref.set(allowed, false)),
          Effect.andThen(Ref.set(isOld, false)),
          Effect.orDie,
          (run) => moveTo("Leaving", run)
        )
      ),
    "leave for another project": leaveTo("Other"),
    "leave for the profile": leaveTo("Profile"),
    "leave the workspace": leaveTo("Away"),
    turnPage: ({ places: { length }, view }: SeenPlace) =>
      when(
        view === "Missing",
        moveTo("Inside", leaveFor(`${addresses.Inside}?query=${length}`))
      ),
  };
};
