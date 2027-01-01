import { expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import * as Str from "effect/String";

import { openMails } from "#test/setup/mails.ts";
import { callOf, calls, shopTest as test } from "#test/setup/shop.ts";

const drawing = `${import.meta.dirname}/setup/logo.svg`;
const saved = "Saved. New mails look like this.";
const pngAddress = "data:image/png;base64,";
const place = "Taken in Berlin";

const taggedPhoto = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAAF3RFWHRDb21tZW50AFRha2VuIGluIEJlcmxpbkYGScwAAAAKSURBVHicY2AAAAACAAFIr6RxAAAAAElFTkSuQmCC",
  "base64"
);

const noise = async (page: Pick<Page, "evaluate">) => {
  const address = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    const image = new ImageData(1024, 512);
    const block = new Uint8Array(65_536);

    canvas.width = image.width;

    canvas.height = image.height;

    for (let start = 0; start < image.data.length; start += block.length) {
      image.data.set(crypto.getRandomValues(block), start);
    }

    canvas.getContext("2d")?.putImageData(image, 0, 0);

    return canvas.toDataURL("image/png");
  });

  return Buffer.from(Str.slice(pngAddress.length)(address), "base64");
};

const holdCall = async (page: Pick<Page, "route">, tag: string) => {
  const call = Promise.withResolvers<Route>();

  await page.route(calls, async (route) => {
    if (Str.includes(tag)(callOf(route))) {
      call.resolve(route);

      return;
    }

    await route.fallback();
  });

  return { call: call.promise };
};

test.describe("the page about the mails", () => {
  test("a drawing becomes as large as a mail allows, and a file that is no picture changes nothing", async ({
    page,
    shop: _shop,
  }) => {
    const { light } = await openMails(page);

    await light.pick(drawing);

    await expect(light.logo).toHaveAttribute("width", "240");

    await light.pick({
      buffer: Buffer.from("no picture"),
      mimeType: "image/png",
      name: "logo.png",
    });

    await expect(
      page.getByText(
        "Your browser cannot show this file as a picture. Try a PNG."
      )
    ).toBeVisible();

    await expect(light.logo).toHaveAttribute("height", "80");

    await expect(light.logo).not.toHaveJSProperty("naturalWidth", 0);
  });

  test("a file that is too large is refused, with the reason", async ({
    page,
    shop: _shop,
  }) => {
    const { light } = await openMails(page);

    await light.pick({
      buffer: Buffer.alloc(10_000_001),
      mimeType: "image/png",
      name: "photo.png",
    });

    await expect(
      page.getByText("This file is larger than 10 MB. Choose a smaller one.")
    ).toBeVisible();

    await expect(light.logo).toBeHidden();
  });

  test("a heavy picture gets small enough for the server, and both logos stay", async ({
    page,
    shop: _shop,
  }) => {
    const { dark, light } = await openMails(page);

    await light.pick(drawing);

    await expect(dark.logo).toBeVisible();

    await dark.pick({
      buffer: await noise(page),
      mimeType: "image/png",
      name: "photo.png",
    });

    await expect(dark.remove).toBeVisible();

    const drawn = await light.logo.getAttribute("src");

    const photo = await dark.logo.getAttribute("src");

    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText(saved)).toBeVisible();

    await page.reload();

    await expect(light.logo).toHaveAttribute("src", drawn ?? "");

    await expect(dark.logo).toHaveAttribute("src", photo ?? "");
  });

  test("a logo does not say where somebody took the photo", async ({
    page,
    shop: _shop,
  }) => {
    const { light } = await openMails(page);

    await light.pick({
      buffer: taggedPhoto,
      mimeType: "image/png",
      name: "photo.png",
    });

    await expect(light.logo).toBeVisible();

    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText(saved)).toBeVisible();

    await page.reload();

    await expect(light.logo).toHaveAttribute("width", "1");

    const address = await light.logo.getAttribute("src");

    const logo = Buffer.from(
      Str.slice(pngAddress.length)(address ?? ""),
      "base64"
    );

    expect(taggedPhoto.toString("latin1")).toContain(place);

    expect(logo.toString("latin1")).not.toContain(place);
  });

  test("mails without a logo for light screens have none", async ({
    page,
    shop: _shop,
  }) => {
    const { dark, light } = await openMails(page);

    await expect(dark.choose).toBeHidden();

    await light.pick(drawing);

    await dark.pick(drawing);

    await expect(dark.remove).toBeVisible();

    await light.remove.click();

    await expect(light.choose).toBeFocused();

    await expect(dark.logo).toBeHidden();

    await expect(dark.choose).toBeHidden();
  });

  test("the field for dark screens takes no file before there is a logo", async ({
    page,
    shop: _shop,
  }) => {
    const { dark, light } = await openMails(page);

    await dark.drop("no picture");

    await light.pick(drawing);

    await expect(dark.logo).toBeVisible();

    await expect(
      page.getByText("This file is not a picture. Try a PNG.")
    ).toBeHidden();
  });

  test.describe("in a dark dashboard", () => {
    test.use({ colorScheme: "dark" });

    test("each preview still has the colors of its screen", async ({
      page,
      shop: _shop,
    }) => {
      const { dark, light } = await openMails(page);

      await expect(light.name).toHaveCSS("color", "rgb(25, 26, 26)");

      await expect(dark.name).toHaveCSS("color", "rgb(244, 244, 242)");
    });
  });

  test("nobody can save while the browser still reads a logo", async ({
    page,
    shop: _shop,
  }) => {
    const { light } = await openMails(page);

    const save = page.getByRole("button", { name: "Save" });

    await page.evaluate(() => {
      const { promise, resolve } = Promise.withResolvers();

      Reflect.set(
        HTMLImageElement.prototype,
        "decode",
        async () => await promise
      );

      document.addEventListener("dblclick", resolve);
    });

    await light.pick(drawing);

    await expect(save).toBeDisabled();

    await page.getByRole("heading", { name: "Name and logo" }).dblclick();

    await expect(light.logo).toBeVisible();

    await expect(save).toBeEnabled();
  });
});

test.describe("a save of the name and the logos", () => {
  test("a logo that another owner saved stays after an owner chose one and took it back", async ({
    colleague,
    page,
    shop: _shop,
  }) => {
    const { light } = await openMails(page);

    const name = page.getByRole("textbox", { name: "Name" });

    await light.pick(drawing);

    await light.remove.click();

    await colleague.goto("/projects/kiosk/settings");

    const { light: other } = await openMails(colleague);

    await other.pick(drawing);

    await colleague.getByRole("button", { name: "Save" }).click();

    await expect(colleague.getByText(saved)).toBeVisible();

    await name.fill("Bakery");

    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText(saved)).toBeVisible();

    await page.reload();

    await expect(name).toHaveValue("Bakery");

    await expect(light.logo).toBeVisible();
  });

  test("an owner takes changes back while the server still saves them", async ({
    page,
    shop: _shop,
  }) => {
    const { call } = await holdCall(page, "mails.saveBrand");

    const { light } = await openMails(page);

    const name = page.getByRole("textbox", { name: "Name" });

    await light.pick(drawing);

    await name.fill("Bakery");

    await page.getByRole("button", { name: "Save" }).click();

    const route = await call;

    await light.remove.click();

    await name.fill("Louver");

    const settings = page.waitForResponse((response) =>
      Str.includes("mails.settings")(response.request().postData() ?? "")
    );

    await route.continue();

    await settings;

    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();

    await expect(name).toHaveValue("Louver");

    await expect(light.logo).toBeHidden();
  });

  test("a save that fails loses no logo, also not one that the owner chose meanwhile", async ({
    page,
    shop: _shop,
  }) => {
    const { call } = await holdCall(page, "mails.saveBrand");

    const { dark, light } = await openMails(page);

    const save = page.getByRole("button", { name: "Save" });

    await light.pick(drawing);

    await save.click();

    const route = await call;

    await dark.pick(drawing);

    await expect(dark.remove).toBeVisible();

    await route.abort();

    await page.unroute(calls);

    await expect(page.getByText(/^Louver did not answer\./u)).toBeVisible();

    await save.click();

    await expect(page.getByText(saved)).toBeVisible();

    await page.reload();

    await expect(light.remove).toBeVisible();

    await expect(dark.remove).toBeVisible();
  });

  test("the page shows what another owner saved right after a save", async ({
    colleague,
    page,
    shop: _shop,
  }) => {
    const { light } = await openMails(page);

    await expect(light.choose).toBeVisible();

    const { call } = await holdCall(page, "mails.settings");

    await light.pick(drawing);

    await page.getByRole("button", { name: "Save" }).click();

    const route = await call;

    const own = await light.logo.getAttribute("src");

    await colleague.goto("/projects/kiosk/settings");

    const { light: other } = await openMails(colleague);

    await other.pick({
      buffer: await noise(colleague),
      mimeType: "image/png",
      name: "photo.png",
    });

    await expect(other.logo).not.toHaveAttribute("src", own ?? "");

    await colleague.getByRole("button", { name: "Save" }).click();

    await expect(colleague.getByText(saved)).toBeVisible();

    await route.continue();

    await expect(light.logo).not.toHaveAttribute("src", own ?? "");
  });
});
