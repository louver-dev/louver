import { expect } from "@playwright/test";
import type { Request } from "@playwright/test";

import { test } from "./setup/app.ts";

const isStyles = (request: Request) => request.resourceType() === "stylesheet";

test("a form that is sent before the scripts are there is not lost", async ({
  installation,
  page,
}) => {
  const code = Promise.withResolvers<undefined>();
  const styles = page.waitForEvent("requestfinished", isStyles);

  await page.route("**/assets/*.js", async (route) => {
    await code.promise;

    await route.continue();
  });

  await page.goto("/", { waitUntil: "commit" });

  await styles;

  await page
    .getByLabel("Code from the server log")
    .fill(installation.setupCode);

  await page.getByLabel("Name").fill("Lena Hofmann");

  await page.getByLabel("Email").fill("lena@kiosk.example");

  await page.getByLabel("New password").fill("correct horse battery");

  await page.getByRole("button", { name: "Create account" }).click();

  code.resolve(undefined);

  await expect(
    page.getByRole("heading", { name: "Create your first project" })
  ).toBeVisible();
});
