import { extract } from "@antithesishq/bombadil/browser";

const environmentLinks =
  ':is(nav[aria-label="Environment"], nav[aria-label="Umgebung"]) a';

const environmentOf = (address: string) =>
  new URL(address).searchParams.get("env") ?? "";

const subjectOf = (address: string) =>
  /\/(?:flags|segments)\/[^/?#]+/u.exec(new URL(address).pathname)?.[0] ?? "";

const numberIn = (text = "") => Number(/\d+/u.exec(text)?.[0] ?? 0);

const isDraftName = (text: string) => /^(?:Draft|Entwurf)$/u.test(text);

const isRetryName = (text: string) =>
  /^(?:Noch einmal versuchen|Try again)$/u.test(text);

/** Whether a button with this text ends the session, and with it the run. */
export const isEndingName = (text: string | null) =>
  /Abmelden|Disconnect|Sign out|Trennen/u.test(text ?? "");

/** What goes wrong on a page that has no fault of its own. */
export const problems = extract(({ document, window }) => {
  const { clientWidth, scrollWidth } = document.documentElement;

  const responses = [
    ...window.performance.getEntriesByType("navigation"),
    ...window.performance.getEntriesByType("resource"),
  ];

  return {
    failedResponses: responses
      .values()
      .filter(
        (entry) =>
          entry instanceof PerformanceResourceTiming &&
          entry.responseStatus >= 500
      )
      .map(({ name }) => name)
      .toArray(),
    headings: document.querySelectorAll("h1").length,
    isBlank: ![...document.body.children].some(
      (element) =>
        element.checkVisibility() && element.getBoundingClientRect().height > 0
    ),
    isBroken:
      document.querySelector('[data-state="error"]') !== null ||
      [...document.querySelectorAll("button")].some((button) =>
        isRetryName(button.textContent)
      ),
    isLoading: document.querySelector('[data-state="loading"]') !== null,
    overflow: scrollWidth - clientWidth,
  };
});

/** What the address says about the environment, the search and the filters. */
export const addressed = extract(({ window }) => {
  const { searchParams } = new URL(window.location.href);

  return {
    environment: searchParams.get("env") ?? "",
    filters: ["state", "tag", "maintainer"].map(
      (name) => searchParams.getAll(name).length
    ),
    query: searchParams.get("query") ?? "",
  };
});

/** What the page shows for them. A page without a search, environments or filters has empty lists. */
export const shown = extract(({ document }) => {
  const links = [
    ...document.querySelectorAll<HTMLAnchorElement>(environmentLinks),
  ];

  const current = links.find((link) => link.ariaCurrent === "true");
  const filters = document.querySelectorAll('[role="group"] > .relative');

  return {
    environment: current === undefined ? "" : environmentOf(current.href),
    environments: links.map((link) => environmentOf(link.href)),
    filters: Array.from(filters, (menu) =>
      numberIn(menu.querySelector('b[aria-hidden="true"]')?.textContent)
    ),
    queries: Array.from(
      document.querySelectorAll<HTMLInputElement>(
        'search input[type="search"]:not([role="combobox"])'
      ),
      ({ value }) => value
    ),
  };
});

/** The places on the page that say whether they have a draft: a flag or a segment in an environment. */
export const places = extract(({ document }) => {
  const [shownEnvironment = ""] = Array.from(
    document.querySelectorAll<HTMLAnchorElement>(
      `${environmentLinks}[aria-current="true"]`
    ),
    ({ href }) => environmentOf(href)
  );

  const links = document.querySelectorAll<HTMLAnchorElement>(
    `:is(th a, ${environmentLinks}):is([href*="/flags/"], [href*="/segments/"])`
  );

  return Array.from(links, (link) => {
    const tags = (link.closest("th") ?? link).querySelectorAll(
      "span:not([data-draft-tag], [data-draft-tag] *)"
    );

    const subject = subjectOf(link.href);

    const environment = [environmentOf(link.href), shownEnvironment].find(
      (key) => key !== ""
    );

    return {
      hasDraft: [...tags].some((tag) => isDraftName(tag.textContent)),
      place: `${subject} ${environment}`,
    };
  });
});

/** The flag or the segment and the environment on the page, and how often somebody saved it. */
export const opened = extract(({ document, window }) => {
  const subject = subjectOf(window.location.href);

  const environment = document.querySelector<HTMLAnchorElement>(
    `${environmentLinks}[aria-current="true"]`
  );

  const history = document.querySelector(
    `nav a[href*="view=history"]:not(${environmentLinks}) span`
  );

  return {
    isAsking:
      document.querySelector('[role="alertdialog"], [role="dialog"]') !== null,
    place:
      subject === "" || environment === null
        ? ""
        : `${subject} ${environmentOf(environment.href)}`,
    revision: history === null ? -1 : numberIn(history.textContent),
  };
});

/** Whether a key can end the session, and what the focus is on. */
export const focused = extract(({ document }) => {
  const { activeElement } = document;

  return {
    canEnd: [...document.querySelectorAll(':focus, [role="menuitem"]')].some(
      (item) => isEndingName(item.textContent)
    ),
    isNumber:
      activeElement instanceof HTMLInputElement &&
      ["decimal", "numeric"].includes(activeElement.inputMode),
    isSearch:
      activeElement instanceof HTMLInputElement &&
      activeElement.type === "search",
  };
});

/** When the browser loaded the document, when it was read, and its address then. */
export const clock = extract(({ window: { location, performance } }) => ({
  document: performance.timeOrigin,
  href: location.href,
  now: performance.timeOrigin + performance.now(),
})).setStateKeyBehavior("excluded");
