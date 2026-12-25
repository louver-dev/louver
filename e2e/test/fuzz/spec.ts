import { always } from "@antithesishq/bombadil";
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
import { isTooFast } from "./pace.ts";
import {
  addressed,
  clock,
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

export const thePageIsNeverBlank = always(() => !problems.current.isBlank);

export const thePageIsNeverBroken = always(() => !problems.current.isBroken);

export const draftsNeverGetLost = always(() => !hasLostDraft());

export const theRevisionNeverGoesBack = always(() => !isOlderThanBefore());

const millisToFollow = 1000;

const isNewDocument = () =>
  clock.current.now - clock.current.document < millisToFollow;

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
  () => isNewDocument() || showsEnvironment()
);

const typed = { fittedAt: 0, texts: new Set([""]) };

const isTyping = () =>
  clock.current.now - typed.fittedAt < millisToFollow &&
  [...typed.texts].some((text) => text.startsWith(addressed.current.query));

const followsTheSearch = () => {
  const { queries } = shown.current;

  for (const query of queries) {
    typed.texts.add(query);
  }

  if (queries.every((query) => query === addressed.current.query)) {
    typed.fittedAt = clock.current.now;

    return true;
  }

  return isTyping();
};

export const theAddressHasTheSearch = always(followsTheSearch);

const showsFilters = () =>
  shown.current.queries.length === 0 ||
  shown.current.filters.length === 0 ||
  addressed.current.filters.join(" ") === shown.current.filters.join(" ");

export const theAddressHasTheFilters = always(
  () => isNewDocument() || showsFilters()
);

export const thereAreNeverTwoTitles = always(
  () => problems.current.headings <= 1
);

export const thePageHasATitle = always(
  () => problems.current.headings > 0 || problems.current.isLoading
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

const findSearch = clicks.filter(
  (action) =>
    isAction(action, "Click") && action.Click.fingerprint.id === "flag-search"
);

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

const canNavigate = () => !isTooFast();
const canPress = () => opened.current.place !== "" || canNavigate();
const pause = actions(() => ["Wait"]).when(isTooFast);

export const visitor = weighted([
  [50, buttons.when(canPress)],
  [25, links.when(canNavigate)],
  [15, inputs.when(canPress)],
  [25, shares],
  [30, searches.when(canNavigate)],
  [5, findSearch],
  [8, keys.when(canNavigate)],
  [4, review],
  [6, scroll],
  [4, hovers],
  [5, back.when(canNavigate)],
  [4, forward.when(canNavigate)],
  [1, reload],
  [2, waitOnce],
  [2, pause],
]);
