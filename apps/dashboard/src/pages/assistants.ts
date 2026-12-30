import { AccessOverview } from "#dashboard/assistants/components/access-overview.ts";
import { areaPage } from "#dashboard/components/page-state/area-page.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";

export const AssistantsPage = areaPage({
  name: "AssistantsPage",
  section: (html) => AccessOverview(html, {}),
  texts: assistantsTexts,
});
