---
paths:
  - "**/test/**"
  - "**/*.test.{ts,tsx}"
  - "e2e/**"
  - "spec/**"
---

# Tests

Each test earns its place: a realistic mistake in our code turns it red, and no other test would catch that mistake. Code without such a risk gets no test.

Test each behaviour once, at the first level that can prove it:

1. **Unit test**: logic without I/O. If a rule holds for every input, such as a calculation or a round trip, use a property test, in Effect code `it.effect.prop` from `@effect/vitest`. Unit tests share processes. A test that changes its process for good, such as the base path of all links, needs the name `*.isolated.test.ts`. A test that needs a real browser, such as for hydration or the `online` event, needs the name `*.browser.test.ts`.
2. **Integration test** (`*.integration.test.ts`): exercise the boundary between components, such as a service and its database.
3. **Playwright** in `e2e`: one test per important user journey through dashboard, API and database, plus what only the whole system shows, such as sessions and server-rendered HTML. Each test has a server and a database of its own, so it creates the data that it needs. After a click or step that navigates, assert the new page first, with `await expect(page).toHaveURL(...)` or its heading, and only then interact with it. A locator can still match the page you are leaving.

When the order of steps or concurrent requests can break a rule, such as "a save on an old revision never wins", describe the rule as a Spock model in `spec`. Every model needs an integration test that runs the real code, records each step, with `recordSteps` from `@louver/server/test-trace` when steps run at the same time, and compares the trace with the model. After changing a model, run `vp run spock` and its integration test.

Name a test after the module it exercises: `test/http/health.integration.test.ts` exercises `src/http/health.ts`. When one file is too long for the tests of a module, add a folder with the name of the module and name each file after the behaviour: `test/ruleset/rulesets/changes.integration.test.ts` exercises `src/ruleset/rulesets.ts`.
