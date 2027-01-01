/** The texts of the page about the mails that Louver sends. */
export const mailsTextsEn = {
  brandLead:
    "They are at the top of every mail. The name is also the sender and appears in the texts.",
  brandTitle: "Name and logo",
  choose: "Choose logo",
  lead: "How the mails from Louver look, and whether they arrive. Only owners see this page.",
  logo: "Logo",
  logoHint:
    "A picture, for example PNG or SVG. Louver scales it to at most {{width}} × {{height}} pixels. Without a logo for dark screens, the other one shows there too.",
  off: "This Louver sends no mails yet. Set MAIL_FROM and SMTP_URL on the server and restart it. On Cloudflare, the EMAIL binding replaces SMTP_URL.",
  preview: {
    dark: "On a dark screen",
    light: "On a light screen",
  },
  problem: {
    "file-too-large":
      "This file is larger than {{megabytes}} MB. Choose a smaller one.",
    "invalid-type": "This file is not a picture. Try a PNG.",
    "too-many-files": "Choose only one file.",
    unreadable: "Your browser cannot show this file as a picture. Try a PNG.",
  },
  remove: "Remove logo",
  save: "Save",
  saved: "Saved. New mails look like this.",
  test: {
    lead: "It goes to {{email}}, with the saved name and logo.",
    notSent: "The test did not work. {{reason}}",
    send: "Send test mail",
    sent: "The mail server took the mail. If it does not arrive, check the spam folder.",
    title: "Test mail",
  },
  title: "Mails",
} as const;
