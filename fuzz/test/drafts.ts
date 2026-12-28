import { isAction } from "@antithesishq/bombadil/actions";
import { lastAction } from "@antithesishq/bombadil/browser/defaults/actions";

import { clock, opened, places } from "./page.ts";

const statesOfChange = 2;
const millisOfSave = 10_000;

const isLookName = (text: string | null) =>
  /^(?:Dark view|Deutsch|Dunkle Ansicht|English|Helle Ansicht|Light view)/u.test(
    text ?? ""
  );

const isPressedButton = () => {
  const action = lastAction.current;

  if (action === null || !isAction(action, "Click")) {
    return false;
  }

  const { href, textContent } = action.Click.fingerprint;

  return href === null && !isLookName(textContent);
};

const isKey = () => {
  const action = lastAction.current;

  return (
    action !== null &&
    (isAction(action, "PressKey") || isAction(action, "TypeText"))
  );
};

const isLoad = () => {
  const action = lastAction.current;

  return (
    ["Back", "Forward", "Reload"].some((name) => name === action) ||
    (action !== null &&
      isAction(action, "PressKey") &&
      action.PressKey.ctrl === true)
  );
};

const memory = {
  change: { place: "", states: 0 },
  document: 0,
  drafts: new Set<string>(),
  isAsking: false,
  now: 0,
  place: "",
  revisions: new Map<string, number>(),
  save: { place: "", until: 0 },
};

const mayEnd = (place: string) =>
  (memory.change.place === place && memory.change.states > 0) ||
  (memory.save.place === place && clock.current.now < memory.save.until);

const noteChange = () => {
  memory.change.states -= 1;

  if (isPressedButton() || isKey()) {
    memory.change = { place: memory.place, states: statesOfChange };

    if (memory.isAsking) {
      memory.save = {
        place: memory.place,
        until: clock.current.now + millisOfSave,
      };
    }
  }

  memory.isAsking = opened.current.isAsking;
  memory.place = opened.current.place;
};

const hasLeftDrafts = () => {
  const isNewDocument = clock.current.document !== memory.document;

  if (!isNewDocument) {
    return false;
  }

  const isLost = !isLoad() && memory.drafts.size > 0;

  memory.document = clock.current.document;

  memory.drafts.clear();

  return isLost;
};

const hasDroppedDraft = () => {
  const lost = places.current.filter(
    ({ hasDraft, place }) =>
      !hasDraft && memory.drafts.has(place) && !mayEnd(place)
  );

  for (const { hasDraft, place } of places.current) {
    if (hasDraft) {
      memory.drafts.add(place);
    } else {
      memory.drafts.delete(place);
    }
  }

  return lost.length > 0;
};

/**
 * Compares the drafts on the page with those that it showed before. A draft may end only through a
 * press or a text on the page of its flag or segment, or while Louver saves it. The browser asks a
 * person first who loads the page again, goes back to a page from before that, or opens a link with
 * Control and Enter, so all drafts may end then.
 */
export const hasLostDraft = () => {
  if (clock.current.now === memory.now) {
    return false;
  }

  noteChange();

  memory.now = clock.current.now;

  const hasLeft = hasLeftDrafts();

  return hasDroppedDraft() || hasLeft;
};

/** Whether the page of a flag or a segment shows an older revision than it did before. */
export const isOlderThanBefore = () => {
  const { place, revision } = opened.current;

  if (place === "" || revision < 0) {
    return false;
  }

  const before = memory.revisions.get(place) ?? 0;

  memory.revisions.set(place, Math.max(before, revision));

  return revision < before;
};
