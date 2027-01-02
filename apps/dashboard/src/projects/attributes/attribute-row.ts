import type { ListedAttributeSchema } from "@louver/contracts/list/attributes/answer";
import type { AttributeRefSchema } from "@louver/contracts/sdk/contexts";
import * as Arr from "effect/Array";

import { writeTexts } from "#dashboard/domain/written-values.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";
import { shorten } from "#dashboard/texts/short-list.ts";

const mostValues = 5;

/** The name of a row, different for each attribute of a project. */
export const attributeKey = ({
  attribute,
  kind,
}: typeof AttributeRefSchema.Type) => `${kind} ${attribute}`;

/** Who told Louver about an attribute. */
export const sourceOf = ({
  sources: [source = "app", other],
}: Pick<typeof ListedAttributeSchema.Type, "sources">) =>
  other === undefined ? source : "both";

/** A row of `SettingsList` with an attribute: what it can be, and who told Louver about it. A value has quotes where the form needs them, such as one with a comma. */
export const attributeRow = (
  i18n: Translator,
  listed: typeof ListedAttributeSchema.Type
) => {
  const { text } = settingsTexts(i18n);
  const { attribute, kind, types, values } = listed;
  const written = Arr.map(values, (value) => writeTexts([value]));

  const what = [
    ...Arr.map(types, (type) => text(`attributes.types.${type}`)),
    ...shorten(written, { i18n, limit: mostValues }),
  ];

  return {
    cells: [
      Arr.join(what, ", "),
      text(`attributes.sources.${sourceOf(listed)}`),
    ] as const,
    key: attributeKey(listed),
    label: `${attribute} (${kind})`,
    note: kind,
    title: attribute,
  };
};
