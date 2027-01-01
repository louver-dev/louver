import { areaPage } from "#dashboard/components/page-state/area-page.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { mailsTexts } from "#dashboard/texts/areas/mails/mails-texts.ts";
import { MailsOverview } from "#dashboard/users/mails/mails-overview.ts";

export const MailsPage = areaPage({
  name: "MailsPage",
  route: AppRoute.subset(["Mails"]),
  section: (html, { user }) => MailsOverview(html, { props: { user } }),
  texts: mailsTexts,
});
