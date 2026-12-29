import { isRefused } from "../api/known-items.ts";
import { loadAgain } from "../components/page-state/load.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { ListProjects } from "./queries/list-projects.ts";

/**
 * Asks again who is signed in and which projects they see, after the server refused a request. The
 * workspace then leads to the sign-in or says that the project is not there.
 */
export const CheckAccess = loadAgain(
  "projects/CheckAccess",
  GetCurrentUser,
  ListProjects
);

/** For the `onChange` of a query: gives `message` when the server refused the request. */
export const whenRefused =
  <M>(message: () => M) =>
  (result: Parameters<typeof isRefused>[0]) =>
    isRefused(result) ? message() : undefined;
