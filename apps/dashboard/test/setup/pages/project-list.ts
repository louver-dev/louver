import { MemberSchema } from "@louver/contracts/project/member";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import type { openApp } from "#test/setup/browser.ts";
import { arcadeOf, jonas, kiosk } from "#test/setup/kiosk.ts";
import { ServerCalls } from "#test/setup/louver/server-mood.ts";

const { role } = HtmlLocator;

/** Jonas as the editor of this many arcades, and then of Kiosk. */
export const withArcades = (count: number) => {
  const projects = [...Arr.makeBy(count, (at) => arcadeOf(at + 1)), kiosk];

  return {
    isSignedIn: true,
    members: Arr.map(projects, ({ id }) =>
      MemberSchema.make({ projectId: id, role: "editor", userId: jonas.id })
    ),
    user: jonas,
    projects,
  };
};

/** The button of the list with all projects. It is there if the person can see more than ten. */
export const projectField = role("combobox", { name: "Project" });

/** The search in the open list of projects. */
export const projectSearch = role("combobox", { name: "Search projects" });

/** The projects in the open list, or only the one with this name. */
export const projectIn = (name?: RegExp) =>
  role("option", name === undefined ? {} : { name }).pipe(
    Locator.inside(role("listbox", { name: "Project" }))
  );

/** Opens the list of projects with the keyboard. */
export const openProjects = (app: Effect.Success<typeof openApp>) =>
  app.keydown(projectField, "ArrowDown");

/** The calls about projects, the first one first. */
export const projectQuestions = ServerCalls.pipe(
  Effect.flatMap(Ref.get),
  Effect.map(Arr.filter(Str.startsWith("projects.")))
);
