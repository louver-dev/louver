import { FindAddress } from "../../components/copy/find-address.ts";
import { AppRoute } from "../../routes.ts";

/** Finds the address of the page where people set a password, for the links that the page shows. */
export const findPasswordPage = FindAddress({
  path: AppRoute.SetPassword.href(),
});
