# @louver/dashboard

The web app of Louver. Owners invite their team and create projects, and everybody manages feature flags and segments with it. The settings of a project have its environments, SDK keys and members. The audit log says who changed what, in a project or in the whole installation. It is built with [Effect UI](https://effect.website), renders on the server first, and gets its data from `/louver/rpc`.

The [worker](../worker) serves it, so the dashboard has no server of its own.

## Start it

```sh
vp run demo
```

This builds the worker and starts it at <http://localhost:8930> with the shop Kiosk: three environments, three people and 25 flags in every state. Sign in as `owner@example.com` with the password `correct horse battery`. Each start has fresh data.

To work on the dashboard, use this instead:

```sh
vp run dev
```

It has the same data at <http://localhost:8931>. The browser shows a change of a source file at once and keeps what you typed, if it can. If it cannot, it loads the page again. You stay signed in, and your data stays until you stop it.

The content security policy does not block anything here. The console of the browser names what it blocks in the built app. The reports about `@vite/client`, the devtools and port 4774 come from the tools.

The button at the top left opens the [Effect UI devtools](https://www.npmjs.com/package/@effect/ui-devtools). They show each message, the state after it, and each request of the page.

Claude Code and Codex can use the devtools too, as the MCP server `effect-ui`. The repository has the configuration for both.

1. Start `vp run dev` and open the dashboard in a browser.
2. Start Claude Code or Codex in this repository. Claude Code asks once if it can use `effect-ui`.
3. Ask, for example, "Which messages does the open page get when I turn a flag off?".

If the assistant started before `vp run dev`, connect the server again. In Claude Code, use `/mcp`.

## Where things are

| Folder | What it has |
| --- | --- |
| `src/routes.ts` | All addresses. Print every link with it. |
| `src/pages` | One file for each page, and a folder for the parts that only this page uses |
| `src/workspace` | The app itself, the navigation with the menu of projects, and which page a route shows |
| `src/assistants`, `src/flags`, `src/projects`, `src/segments`, `src/session`, `src/users` | One folder for each topic, with its `queries` and its components |
| `src/domain` | Rules without a page: how flags are searched, filtered, sorted and grouped |
| `src/flag-config` | Drafts of what a flag does, or who belongs to a segment, in one environment: edits, unfinished rules, the difference of two versions, and what happens when somebody else saves in the meantime. `drafts` keeps and saves them. |
| `src/flags/flag-view`, `src/flags/editor`, `src/flags/drafts` | The page of a flag, the editor for its rules, and what a person sees of their draft |
| `src/flags/details` | The forms for what a flag is in every environment: create it, change its name or variants, delete it |
| `src/projects/environments`, `src/projects/sdk-keys`, `src/projects/members`, `src/projects/details` | The four parts of the settings of a project |
| `src/projects/changes` | The changes of the settings that ask first |
| `src/components` | Parts that several topics use |
| `src/texts` | The main texts in English and German. Each part of the flag pages has a folder of its own. |
| `src/texts/areas` | The texts of the other areas, such as the assistants, and of the editor for rules and drafts. They load with the code of the area. |
| `src/server` | Page rendering, assets and security headers |

Colors, buttons and other controls come from [`@louver/ui`](../../packages/ui/README.md), texts from [`@louver/i18n`](../../packages/i18n/README.md).

## Add a page

1. Add the route to `AppRoute` in `src/routes.ts`. For a page beside the navigation, add its name to `WorkspaceRoute` too.
2. Write the texts in `src/texts/areas/reports/en.ts` and `src/texts/areas/reports/de.ts`. Put both languages together in `src/texts/areas/reports/reports-texts.ts`:

   ```ts
   export const reportsTexts = areaTexts({
     source: reportsTextsEn,
     translations: { de: reportsTextsDe },
   });
   ```

3. Write the page in `src/pages`. `Page` draws the bar with the title, and `head` sets the title of the window:

   ```ts
   export const ReportsPage = Html.component({
     message: Schema.Never,
     model: Schema.Struct({}),
     name: "ReportsPage",
     reads: { i18n: Texts },
   }).make({
     head: ({ reads }) => [Head.title(reportsTexts(reads.i18n).text("title"))],
     init: () => ({}),
     update: (state) => state.model,
     view: (html) => {
       const texts = reportsTexts(html.reads.i18n);

       return Page(html, {
         children: [html.p.children(texts.text("lead"))],
         title: texts.text("title"),
       });
     },
   });
   ```

   For a page with one section, `areaPage` from `src/components/page-state/area-page.ts` does all of this, as in `src/pages/users.ts`.

4. Show it for its route in `src/workspace/workspace-page.ts`. The type check fails until you do. A page for owners only also goes into `isForOwners` there. Everybody else sees that the page does not exist.
5. For a link in the navigation, add it to `src/workspace/navigation.ts`. The menu of projects then keeps the area when a person changes to another project.
6. If the page adds more than about 5 kB to the download, load its code on its own, as below.

A page that is not public leads signed-out visitors to the sign-in, and back after it.

After a change of the page, `Page` puts the focus on its title. A link that shows another part of the same page keeps the focus.

## Load the code of a page on its own

A visitor gets the code of the page that they open, not of all pages. To make a page lazy, add it to `Late` in `src/workspace/late-pages.ts`:

```ts
ReportsPage: lateComponent(
  "ReportsPage",
  () => import("../pages/reports.ts")
),
```

In the same file, `partsOf` says what each route loads. Add the page there, and show it as `Late.ReportsPage` in `src/workspace/workspace-page.ts`. The server then puts links to its code into the HTML, so that the browser loads everything at once. For people who open another page first, the code loads in the background, one page after the other and the flags first, so the page opens at once. No other file may import the page itself, except for its types.

Code that several pages use goes into one of five files, which `vite.config.ts` chooses:

| File | Who loads it |
| --- | --- |
| `shared` | The sign-in and all pages of the workspace |
| `shared-sign-in` | The sign-in, the page for a new password, and the consent |
| `shared-workspace` | All pages of the workspace, because the workspace itself or the flag list needs it |
| `shared-editor` | The page of a flag and the page of a segment |
| `shared-areas` | Other pages that need it. The flag list does not load it. |

The texts of an area load with its code, in both languages. Import `reportsTexts` only in the code of the area. The main texts in `src/texts/en.ts` and `src/texts/de.ts` are in the first file that every visitor loads. Put a text there only if the navigation, a shared component or another area needs it too, and keep it short. Shared components such as `ListSection` and `Question` take the main translator, `html.reads.i18n`.

When you update Louver, the old files are gone. A tab that still runs the old version loads the page again, once, when it needs one of them.

`apps/worker/test/installation/dashboard.integration.test.ts` fails when the sign-in or the flag list needs much more code than now. Before you raise its limit, check what the new code is for.

## Read and change data

Write a query as a `UiRpc.QueryService`, as in `src/projects/queries/list-projects.ts`. A component names it under `queries` and reads the result from `html.queries`. The server fills it in for the first page, and components that use the same query share one request.

Write a change as a `UiRpc.CommandService`, as in `src/projects/components/create-project.ts`. List the queries that it makes stale under `invalidates`, and give its layer to the component with `changeLayer`:

```ts
Component.provide(changeLayer(RunCreateProject));
```

If a command of your own calls the change, `invalidates` has no effect. Run `Query.invalidate` with the stale queries there, as in `src/assistants/removal/remove-access.ts`.

If the server can refuse a change because the person lost their role, give `changeLayer` a second argument that loads the rights again. The settings of a project pass `reloadSettings` from `src/projects/changes/change-problem.ts`, and `whyUnchanged` there says why nothing changed.

When the session is over, the server refuses the request and the client reports it to `SessionNews` in `src/api/session-news.ts`. The workspace then leads to the sign-in and back to the same page, without a page load. So a query or a change does not have to handle the end of the session.

All tabs of a browser share one session, so somebody else can sign in from another tab. `FollowSession` in `src/api/follow-session.ts` and `AuthClient` name the person whose data the tab shows with every request, and the server refuses it when the session belongs to somebody else. The workspace then forgets the drafts and loads the page again. A page outside the workspace that shows data of the signed-in user needs `showUser` from `src/session/show-user.ts`.

`hearNews` in `src/session/tab-session.ts` decides what the workspace does when it hears of its session: ask who is signed in, go on, open the sign-in, or load the page again for somebody else. It follows the model in `spec/tab-session.spock`: change the model first, and then the code.

A call that has no answer after 30 seconds fails like a call without a connection. The limit is `answerLimit` in `src/api/answer-limit.ts`, and it holds for every call to `/louver/rpc` and `/louver/auth`, so a query or a change needs no limit of its own. A request to `/louver/live` fails only after 35 seconds without any data, so a long list can take longer on a slow connection.

Show a list that a query loads with `ListSection` from `src/components/list-section.ts`. It has the title with the number of items, a button, news about the last change, and what people see while the list loads, is empty or does not load. Draw the items with `Table` from `@louver/ui/table`. `src/assistants/components/access-overview.ts` has two of them. Give it `emptyAction` for the button that adds the first item. Ask with `Question` before something goes away, or with `KeyQuestion` from `src/components/form/key-question.ts` if it takes other things with it and nobody can get it back. Put a form into a `Dialog` with `DialogForm`, and show a new secret or link with `ShownOnce` from `src/components/copy/shown-once.ts`. For a link to Louver itself that people pass on, `FindAddress` from `src/components/copy/find-address.ts` gives the full address.

For the flags of a project, use `WatchFlags` from `src/flags/queries/watch-flags.ts`, and for its segments `WatchSegments` from `src/projects/queries/watch-segments.ts`. Read the result with `liveItems` from `src/api/live-query.ts`. Each loads its full list once. Then both share one connection while the tab is visible, so you see the changes of others by themselves and need no `invalidates`. While `flags.waiting` is true, the connection is lost or the list loads again, and the flags may be out of date: show `ConnectionNotice`.

To hide a control from people who can only read, ask `canEdit` from `src/projects/can-edit.ts`, `canDelete` for what goes away in every environment, and `canManage` from `src/projects/can-manage.ts` for the settings of the project. To let a person choose somebody who can see the project, offer `peopleIn` from the same file.

A component with `onPropsChange` puts all its props into the first HTML of the page. If they are large, such as a configuration with thousands of keys, leave it out and draw `WhenChanged` from `src/components/page-state/when-changed.ts` with the one value that matters.

## Drafts

A change to the rules of a flag, or to who belongs to a segment, is a draft until the person saves it. `Drafts` in `src/flag-config/drafts/drafts.ts` keeps all drafts above the pages, so they survive a change of the page, a lost connection and a new sign-in after the end of the session. Drafts are not on the server. The browser keeps them in its `localStorage`, so they also survive a reload and a closed tab. The dashboard asks before the sign-out: every button for it sends `PressedSignOut` to `SigningOut` in `src/flag-config/drafts/signing-out.ts`.

**A draft can hold keys of real users**, for example in an exception. Anybody who can use the browser profile can read it there, under `louver:draft:<base path>/:<user id>:<place>`, until one of these removes it:

- The person saves or discards it, or signs out.
- Somebody else signs in to this installation in the same browser.
- The person deletes the flag, the segment, the environment or the project. If somebody else did, the next visit after one day removes it.
- Nobody has changed it for 30 days. The next visit removes it.
- This version of Louver cannot read it.

If nobody signs out and nobody comes back, the browser keeps it. If the storage is full or blocked, the drafts are only in the tab, and the browser asks before the tab closes.

All tabs show the same draft of a place, and a change in one tab shows in the others. The history for "Undo" stays in its tab, and a reload ends it. `src/flag-config/drafts/draft-storage.ts` reads and writes the storage, `kept-drafts.ts` beside it decides what a tab does with it. They follow the model in `spec/stored-drafts.spock`.

The server draws the saved version, because it does not know the drafts. The script in `index.html` hides what has `data-draft` before the browser draws it, if there is a stored draft for that place. So nobody sees the saved version for a moment. Put what a new page shows of a draft into `DraftSection`, which has that attribute. `DraftTag` puts the mark "Draft" on a place in the same way.

A save can be slower than the live connection, its answer can get lost, the session can end, and somebody else can save in the meantime. `stepEntry`, `startSave` and `answerSave` in `src/flag-config/drafts/draft-step.ts` decide what happens to the draft then. They follow the model in `spec/flag-drafts.spock`: change the model first, and then the code.

A draft keeps every text as the person wrote it, also a wrong one, so undo and discard reset the fields too. `editable` in `src/flag-config/editable/config.ts` opens a saved configuration for changes, `finish` turns it into what the server gets, and `unfinishedIn` says what nobody can save yet. A trip through both without a change has to give the same configuration.

To change a draft from another place, send an edit. `current` is the newest revision that the page has loaded:

```ts
state.send(
  Drafts,
  DraftsMessage.SteppedDraft({
    current,
    place,
    step: DraftStep.Edited({ edit, flag }),
  })
);
```

A segment has the same drafts and the same editor. For both, it is a flag with two variants: its included keys and its rules get the one, its excluded keys the other. `src/flag-config/drafts/segment-config.ts` translates a saved segment into this form, and the draft back before the save. So a new way to change a draft works for flags and segments, and only the texts in `segmentOwner` from `src/segments/members/segment-owner.ts` are different.

To put a mark on something that has a draft, name `drafts: Drafts` under `reads` and use `DraftTag`, or ask `hasDraft`.

Send `ArrivedList` when all flags or all segments of a project and its environments have arrived, and `LostSubject` after you delete a flag, a segment, an environment or a project. Drafts of what is gone go away then, so nobody has to answer for them at the sign-out.

## Pages that are late, broken or missing

Show the data of a page inside `PageState`. It draws the window while the data loads, says what went wrong, and has the button "Try again":

```ts
const Retry = loadAgain(ListReports);

return PageState(html, {
  onEmit: { Retried: () => Message.PressedRetry() },
  props: { size: "page", status: loadStatus(html.queries.reports) },
  slots: { page },
});
```

Leave `page` empty until the data is there, and run `Retry.make()` on `PressedRetry`. `loadStatus` takes all queries that the page cannot do without. It keeps a lost connection apart from an error of the server, because the two have different texts. `src/pages/projects/flags.ts` is a full example.

You do not need more than that for the other cases:

| What happens | What people see |
| --- | --- |
| The address does not exist, or the project is not for this user | `NotFoundPage`, with the status 404 |
| A page beside the navigation crashes, or its code does not load | The navigation, and the same window with "Try again", which builds the page again |
| A part of a page crashes, such as the history | The rest of the page, and in its place what happened with "Try again" |
| The server gets an error for the data of the page | The page with "Try again", with the status 503. Data that is only late keeps the status 200. |
| The app does not start, or crashes as a whole | A page with "Reload page" that works without the app |
| The server cannot render the page | The same page with the status 500. The cause is in the log only. |

Give a part that people can do without, such as the check for one person, to `guardedSection`. It keeps a crash in the place of that part.

For something else that a user looks up by its address and that does not exist, return `NotFoundPage(html, { props: { size: "page" } })`. The pages of a flag and of a segment show `MissingFlag` and `MissingSegment` instead, which look the same and lead back to the list. An environment that the project does not have shows `MissingEnvironment`, with a link to the first one.

The page that works without the app is part of every answer, in a `<template>`. The script in `index.html` shows it, so check that file when you change how the app starts.

## Search, filters and sort

The address of the flag list holds the search, the filters, the sort order and the environment, for example `/projects/kiosk/flags?query=cart&state=off&tag=Checkout`. A link to it shows the same flags, and the back button takes the last filter away. To lead to a filtered list from another page, print the address with `AppRoute.Flags.href({ params, search })`.

A long list draws only its first flags, and more when a person scrolls or tabs near them. A test that needs a flag further down searches for it first.

## Test it

`test/setup/browser.ts` opens the whole app at an address, against a server with one user and one project:

```ts
layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "the users for an owner",
  (it) => {
    it.effect("opens", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(HtmlLocator.role("heading", { name: "Users" }))
          .toExist();
      })
    );
  }
);
```

The tests run against a small Louver in memory. It takes its calls from `@louver/rpc`, so TypeScript tells you when a new call has no answer there. Add the answer to the file of its area in `test/setup/louver`.

`vp run e2e` goes through the built app in Chromium, Firefox and WebKit. Keep it for what only a real browser can show. If the browsers are missing, run `vp exec --filter @louver/e2e playwright install`.

`vp run fuzz` presses, types and goes back and forth at random for about 25 minutes, while a colleague saves changes to the same flags. It fails if a draft gets lost, the address and the page disagree, or a page crashes, stays empty or scrolls sideways. `fuzz/test/spec.ts` has the rules, and CI does not run it. `FUZZ_TIME="20 seconds" vp run fuzz` spends less time on each start page. To see how a run came to a problem, open its trace: `vp exec --filter @louver/fuzz bombadil browser inspect <trace>`.

## Serve it from another app

```ts
import { dashboardRoutes } from "@louver/dashboard/routes";

const Dashboard = dashboardRoutes({ basePath: "/tool" });
```

Add this layer to the router that also serves `/louver/rpc` and `/louver/auth`, and add `dashboardClient()` from `@louver/dashboard/vite` to the plugins of its Vite config. One process can serve the dashboard at one base path only.

If your server accepts a sign-in only from one address, pass that address as `appUrl`. A visitor who opens the sign-in at another address of the server, such as `127.0.0.1` instead of `localhost`, then gets a link to it.
