import { FindAddress } from "#dashboard/components/copy/find-address.ts";
import { AppRoute } from "#dashboard/routes.ts";

/** Finds the address of the page where people set a password, for the links that the page shows. */
export const findPasswordPage = FindAddress({
  path: AppRoute.SetPassword.href(),
});
