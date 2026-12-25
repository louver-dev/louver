import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { Flags } from "../../domain/live-flags.ts";
import type { AppRoute } from "../../routes.ts";
import { FlagView } from "./flag-view.ts";
import type { FlagViewProps } from "./flag-view.ts";
import { MissingFlag } from "./missing-flag.ts";

/** The flag that an address names, if the project has it. */
export const flagOfRoute = (
  flags: Flags,
  { params: { flagKey } }: ReturnType<typeof AppRoute.Flag>
) => Arr.findFirst(flags, ({ key }) => key === flagKey);

/** The flag that the address names, or a page that says that it does not exist. */
export const FlagAt = <M>(
  html: Html.H<M>,
  options: Omit<FlagViewProps, "flag"> & { readonly flags: Flags }
) => {
  const { flags, ...props } = options;

  return Option.match(flagOfRoute(flags, props.route), {
    onNone: () => MissingFlag(html, { props: { route: props.route } }),
    onSome: (flag) => FlagView(html, { props: { ...props, flag } }),
  });
};
