import { signInCodeTexts } from "#dashboard/texts/areas/sign-in-code/sign-in-code-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type { Step } from "./fields.ts";

/** The title of the page, what stands below it, and the button that sends the form. */
export const stepTexts = (i18n: Translator, step: Step) => {
  const signIn = i18n.text("signIn.submit");

  const codeTexts = signInCodeTexts(i18n);

  const texts: Readonly<
    Record<
      Step,
      {
        readonly lead?: string;
        readonly submit: string;
        readonly title: string;
      }
    >
  > = {
    "app-code": {
      lead: codeTexts.text("appLead"),
      submit: signIn,
      title: codeTexts.text("appTitle"),
    },
    "backup-code": {
      lead: codeTexts.text("backupLead"),
      submit: signIn,
      title: codeTexts.text("backupTitle"),
    },
    forgotten: {
      lead: i18n.text("forgotten.lead"),
      submit: i18n.text("forgotten.submit"),
      title: i18n.text("forgotten.title"),
    },
    password: {
      submit: i18n.text("setPassword.submit"),
      title: i18n.text("setPassword.title"),
    },
    setup: {
      lead: i18n.text("setup.lead"),
      submit: i18n.text("setup.submit"),
      title: i18n.text("setup.title"),
    },
    "sign-in": { submit: signIn, title: i18n.text("signIn.title") },
  };

  return texts[step];
};
