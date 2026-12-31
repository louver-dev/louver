import { areaPage } from "#dashboard/components/page-state/area-page.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { UsersOverview } from "#dashboard/users/components/users-overview.ts";

export const UsersPage = areaPage({
  name: "UsersPage",
  route: AppRoute.subset(["Users"]),
  section: (html, props) => UsersOverview(html, { props }),
  texts: usersTexts,
});
