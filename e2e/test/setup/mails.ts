import type { FileChooser, Page } from "@playwright/test";

/** Opens the page about the mails. `light` and `dark` are the logos for such a screen, and `pick` chooses a file. Playwright does not notice a file picker that `showPicker` opens in WebKit, so the page opens it with `click`. */
export const openMails = async (
  page: Pick<Page, "evaluate" | "evaluateHandle" | "getByRole" | "waitForEvent">
) => {
  await page.evaluate(() => {
    Reflect.deleteProperty(HTMLInputElement.prototype, "showPicker");
  });

  await page.getByRole("link", { name: "Mails" }).click();

  const screen = (name: string) => {
    const figure = page.getByRole("figure", { name });

    return {
      choose: page.getByRole("button", { name: `Choose logo ${name}` }),
      drop: async (text: string) => {
        const dataTransfer = await page.evaluateHandle((content) => {
          const files = new DataTransfer();

          files.items.add(new File([content], "logo.txt"));

          return files;
        }, text);

        await figure.dispatchEvent("drop", { dataTransfer });
      },
      logo: figure.getByRole("img", { name: "Logo" }),
      name: figure.getByText("Louver"),
      pick: async (file: Parameters<FileChooser["setFiles"]>[0]) => {
        const opened = page.waitForEvent("filechooser");

        await figure.getByRole("button", { name: "Choose logo" }).click();

        const chooser = await opened;

        await chooser.setFiles(file);
      },
      remove: page.getByRole("button", { name: `Remove logo ${name}` }),
    };
  };

  return {
    dark: screen("On a dark screen"),
    light: screen("On a light screen"),
  };
};
