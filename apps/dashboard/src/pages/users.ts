import { areaPage } from "#dashboard/components/page-state/area-page.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { UsersOverview } from "#dashboard/users/components/users-overview.ts";

export const UsersPage = areaPage({
  name: "UsersPage",
  section: (html, user) => UsersOverview(html, { props: { user } }),
  texts: usersTexts,
});
