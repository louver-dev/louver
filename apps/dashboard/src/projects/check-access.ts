import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { loadAgain } from "../components/page-state/load.ts";
import { GetCurrentUser } from "../session/queries/get-current-user.ts";
import { ListProjects } from "./queries/list-projects.ts";

/**
 * Asks again who is signed in and which projects they see, after the server refused a request. The
 * workspace then leads to the sign-in or says that the project is not there.
 */
export const CheckAccess = loadAgain(GetCurrentUser, ListProjects);

/**
 * For the `onChange` of a query: gives `message` when the server refused the request, and nothing
 * when it only could not be reached.
 */
export const whenRefused =
  <M>(message: () => M) =>
  (result: AsyncResult.AsyncResult<unknown, { readonly _tag: string }>) =>
    AsyncResult.error(result).pipe(
      Option.filter(({ _tag }) => _tag !== "UiRpcError"),
      Option.map(message),
      Option.getOrUndefined
    );
