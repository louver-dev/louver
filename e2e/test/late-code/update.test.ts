import { expect } from "@playwright/test";
import type { Request } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";

import {
  flagsCode,
  updatedTest as test,
  updateAgain,
} from "#test/setup/late-code.ts";

const isPageLoad = (request: Request) => request.resourceType() === "document";

test.describe("after an update of Louver", () => {
  test.use({ logsErrors: true });

  test("a person gets the new version when the code of a page is gone", async ({
    page,
    shop: { openFlags },
  }) => {
    const isLoadedAgain = page.waitForRequest(isPageLoad);

    await openFlags();

    await isLoadedAgain;

    await page.unroute(flagsCode);

    await expect(page.getByText("25 flags")).toBeVisible();
  });

  test("a person gets the version after that one too", async ({
    page,
    shop: { openFlags, problem },
  }) => {
    await updateAgain(page);

    const isLoadedAgain = page.waitForRequest(isPageLoad);

    await openFlags();

    await isLoadedAgain;

    await page.waitForRequest(isPageLoad);

    await page.unroute(flagsCode);

    await expect(page.getByText("25 flags")).toBeVisible();

    await expect(problem).toBeHidden();
  });

  test("a page does not load again while a proxy answers for Louver", async ({
    page,
    shop: { openFlags, problem, retry },
  }) => {
    await page.route("**/*", async (route) => {
      await route.fulfill({
        body: "Bad gateway",
        status: HttpStatus.fromLiteral("BadGateway"),
      });
    });

    const isChecked = page.waitForResponse(
      (response) => response.request().method() === "HEAD"
    );

    await openFlags();

    await isChecked;

    const isMissingAgain = page.waitForEvent("console");

    await retry.click();

    await isMissingAgain;

    await expect(problem).toBeVisible();
  });

  test("a page whose code stays away loads again only once", async ({
    page,
    shop: { openFlags, problem, retry },
  }) => {
    const pageLoads: string[] = [];

    page.on("request", (request) => {
      if (isPageLoad(request)) {
        pageLoads.push(request.url());
      }
    });

    const isLoadedAgain = page.waitForRequest(isPageLoad);

    await openFlags();

    await isLoadedAgain;

    await page.waitForLoadState();

    await expect(problem).toBeVisible();

    const isMissingAgain = page.waitForEvent("console");

    await retry.click();

    await isMissingAgain;

    await expect(problem).toBeVisible();

    await expect(
      page.getByRole("link", { exact: true, name: "Segments" })
    ).toBeVisible();

    expect(pageLoads).toHaveLength(1);
  });
});
