import { AccessOverview } from "../assistants/components/access-overview.ts";
import { areaPage } from "../components/page-state/area-page.ts";
import { assistantsTexts } from "../texts/areas/assistants/assistants-texts.ts";

export const AssistantsPage = areaPage({
  name: "AssistantsPage",
  section: (html) => AccessOverview(html, {}),
  texts: assistantsTexts,
});
