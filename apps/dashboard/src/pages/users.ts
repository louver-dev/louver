import { areaPage } from "../components/page-state/area-page.ts";
import { usersTexts } from "../texts/areas/users/users-texts.ts";
import { UsersOverview } from "../users/components/users-overview.ts";

export const UsersPage = areaPage({
  name: "UsersPage",
  section: (html, user) => UsersOverview(html, { props: { user } }),
  texts: usersTexts,
});
