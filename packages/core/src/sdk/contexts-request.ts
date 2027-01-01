import type {
  Description,
  Descriptions,
} from "#core/description/description.ts";

import { sdkPath } from "./address.ts";

const again = "Louver gets it again with the next connection, or in a day";

const problems = {
  204: "",
  400: "Louver cannot read the description of your users. The name of a kind, such as `user`, has up to 128 letters, digits, dots, underscores and hyphens, and starts with a letter or a digit. An attribute has another name than `key`, a list has at least one text, and each name and text has up to 256 characters",
  404: "",
  405: "",
  409: "The project has too many attributes and values, so Louver did not store the new ones of this app. Describe an attribute with many values as `text`",
};

const isKnown = (status: number): status is keyof typeof problems =>
  status in problems;

/**
 * Prepares what tells a Louver server which attributes the users of an app have.
 *
 * @param url - The address of the server.
 * @param described - What the app says about its users, or about several kinds.
 * @returns The whole address and the JSON, or `undefined` if the app describes nothing.
 */
export const contextsRequest = (
  url: string,
  {
    contexts,
    user,
  }: {
    readonly contexts?: Descriptions | undefined;
    readonly user?: Description | undefined;
  }
) => {
  const described = contexts ?? (user && { user });

  return (
    described && {
      body: JSON.stringify(described),
      url: `${url.replace(/\/$/u, "")}${sdkPath}/contexts`,
    }
  );
};

/** What to tell the developer if the description did not reach the server. */
export const contextsLost = `Louver did not get the description of your users. ${again}`;

/**
 * Says what to tell the developer about the answer to a description. An older server answers 404, and a Next.js app that does not export `PUT` answers 405. That is no problem, because the flags work without the description.
 *
 * @param status - The status of the answer.
 * @returns The message, or an empty text if there is no problem.
 */
export const problemWithContexts = (status: number) =>
  isKnown(status)
    ? problems[status]
    : `Louver answered with status ${status} to the description of your users. ${again}`;
