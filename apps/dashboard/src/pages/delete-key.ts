import { areaPage } from "#dashboard/components/page-state/area-page.ts";
import { DeleteKey } from "#dashboard/pages/delete-key/delete-key.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { contextKeysTexts } from "#dashboard/texts/areas/context-keys/context-keys-texts.ts";

export const DeleteKeyPage = areaPage({
  name: "DeleteKeyPage",
  route: AppRoute.subset(["DeleteKey"]),
  section: (html) => DeleteKey(html, {}),
  texts: contextKeysTexts,
});
