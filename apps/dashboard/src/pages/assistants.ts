import { AccessOverview } from "#dashboard/assistants/components/access-overview.ts";
import { areaPage } from "#dashboard/components/page-state/area-page.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";

export const AssistantsPage = areaPage({
  name: "AssistantsPage",
  route: AppRoute.subset(["Assistants"]),
  section: (html, { route }) => AccessOverview(html, { props: { route } }),
  texts: assistantsTexts,
});
