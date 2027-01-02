import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SwitchLinks } from "@louver/ui/switch-links";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** Links that show the same page in another environment. `hrefOf` gives its address. */
export const EnvironmentLinks = <M>(
  html: Html.H<M>,
  options: {
    readonly current: typeof EnvironmentSchema.Type;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly hrefOf: (environmentKey: EntityKey) => string;
    readonly i18n: Translator;
  }
) =>
  SwitchLinks(html, {
    items: Arr.map(options.environments, ({ id, key, name }) => ({
      href: options.hrefOf(key),
      isCurrent: id === options.current.id,
      label: name,
    })),
    label: options.i18n.text("flags.environment"),
  });
