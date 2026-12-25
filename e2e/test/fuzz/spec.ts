import { always, eventually, now } from "@antithesishq/bombadil";
import { isAction } from "@antithesishq/bombadil/actions";
import { actions, weighted } from "@antithesishq/bombadil/browser";
import {
  back,
  clicks,
  forward,
  hovers,
  inputs,
  reload,
  scroll,
  waitOnce,
} from "@antithesishq/bombadil/browser/defaults/actions";

import { hasLostDraft, isOlderThanBefore } from "./drafts.ts";
import {
  addressed,
  focused,
  isEndingName,
  opened,
  problems,
  shown,
} from "./page.ts";

export {
  noConsoleErrors,
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

export const theServerNeverFails = always(
  () => problems.current.failedResponses.length === 0
);

export const thePageIsNeverBlank = always(
  now(() => problems.current.isBlank).implies(
    eventually(() => !problems.current.isBlank).within(2, "seconds")
  )
);

export const thePageIsNeverBroken = always(() => !problems.current.isBroken);

export const draftsNeverGetLost = always(() => !hasLostDraft());

export const theRevisionNeverGoesBack = always(() => !isOlderThanBefore());

const showsEnvironment = () => {
  const { environment, environments } = shown.current;
  const [first = ""] = environments;

  return (
    environments.length === 0 ||
    environment ===
      (addressed.current.environment === ""
        ? first
        : addressed.current.environment)
  );
};

export const theAddressHasTheEnvironment = always(
  now(() => !showsEnvironment()).implies(
    eventually(showsEnvironment).within(3, "seconds")
  )
);

const showsSearch = () =>
  shown.current.queries.every((query) => query === addressed.current.query);

export const theAddressHasTheSearch = always(
  now(() => !showsSearch()).implies(
    eventually(showsSearch).within(3, "seconds")
  )
);

const showsFilters = () =>
  shown.current.queries.length === 0 ||
  addressed.current.filters.join(" ") === shown.current.filters.join(" ");

export const theAddressHasTheFilters = always(
  now(() => !showsFilters()).implies(
    eventually(showsFilters).within(3, "seconds")
  )
);

export const thereAreNeverTwoTitles = always(
  () => problems.current.headings <= 1
);

export const thePageHasATitle = always(
  now(() => problems.current.headings === 0).implies(
    eventually(() => problems.current.headings === 1).within(5, "seconds")
  )
);

export const nothingScrollsSideways = always(
  () => problems.current.overflow <= 1
);

const enter = 13;
const keyCodes = [9, enter, 27, 32, 37, 38, 39, 40];

const keys = actions(() =>
  keyCodes.map((code) => ({ PressKey: { code } }))
).when(() => !focused.current.canEnd);

const review = actions(() => [{ PressKey: { code: enter, ctrl: true } }]).when(
  () => opened.current.place !== ""
);

const shares = actions(() => [
  { TypeText: { text: { Regexp: "[0-9]{1,3}([.,][0-9]{1,3})?" } } },
]).when(() => focused.current.isNumber);

const searches = actions(() => [
  { TypeText: { text: { Regexp: "[a-z]{1,3}( [a-z]{1,2})?" } } },
]).when(() => focused.current.isSearch);

const presses = clicks.filter(
  (action) =>
    !isAction(action, "Click") ||
    !isEndingName(action.Click.fingerprint.textContent)
);

const links = presses.filter(
  (action) =>
    isAction(action, "Click") && action.Click.fingerprint.href !== null
);

const buttons = presses.filter(
  (action) =>
    !isAction(action, "Click") || action.Click.fingerprint.href === null
);

export const visitor = weighted([
  [50, buttons],
  [25, links],
  [15, inputs],
  [25, shares],
  [20, searches],
  [8, keys],
  [4, review],
  [6, scroll],
  [4, hovers],
  [5, back],
  [4, forward],
  [1, reload],
  [2, waitOnce],
]);
