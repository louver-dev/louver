import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import { createFilter } from "vite-plus";

import { runJson } from "./run.ts";

const Strings = Schema.Array(Schema.String);

const Setting = Schema.Union([Schema.String, Schema.Array(Schema.Unknown)]);
const Rules = Schema.Record(Schema.String, Setting);

const Config = Schema.Struct({
  categories: Schema.Record(Schema.String, Schema.String),
  ignorePatterns: Strings,
  jsPlugins: Schema.Array(
    Schema.Struct({ name: Schema.String, specifier: Schema.String })
  ),
  options: Schema.Record(Schema.String, Schema.Unknown),
  overrides: Schema.Array(
    Schema.Struct({
      excludeFiles: Schema.optional(Strings),
      files: Strings,
      plugins: Schema.optional(Schema.NullOr(Strings)),
      rules: Rules,
    })
  ),
  plugins: Strings,
  rules: Rules,
});

const NativeRules = Schema.NonEmptyArray(
  Schema.Struct({
    category: Schema.String,
    scope: Schema.String,
    value: Schema.String,
  })
);

const Meta = Schema.Struct({
  deprecated: Schema.optional(Schema.Unknown),
  docs: Schema.optional(
    Schema.Struct({ requiresTypeChecking: Schema.optional(Schema.Boolean) })
  ),
});

const JsPlugin = Schema.Struct({
  default: Schema.Struct({
    rules: Schema.Record(
      Schema.String,
      Schema.Struct({ meta: Schema.optional(Meta) })
    ),
  }),
});

export interface RuleOptions {
  readonly name: string;
  readonly options: readonly unknown[];
  readonly zones?: readonly string[];
}

interface AvailableRule {
  readonly byCategory?: string | undefined;
  readonly name: string;
  readonly reason?: string | undefined;
  readonly scope: string;
}

const dashed = (scope: string) => scope.replaceAll("_", "-");

class PluginNotLoaded extends Schema.TaggedError<
  PluginNotLoaded,
  { readonly brand: unique symbol }
>()("PluginNotLoaded", { cause: Schema.Defect(), specifier: Schema.String }) {}

const reasonFromPlugin = ({ deprecated, docs }: typeof Meta.Type) => {
  if (Predicate.isTruthy(deprecated)) {
    return "The plugin has deprecated it.";
  }

  return docs?.requiresTypeChecking === true
    ? "It needs type information, which oxlint does not pass to JavaScript plugins."
    : undefined;
};

const rulesOfPlugin = Effect.fnUntraced(function* (
  plugin: (typeof Config.Type)["jsPlugins"][number]
) {
  const loaded = yield* Effect.tryPromise({
    catch: (cause) =>
      new PluginNotLoaded({ cause, specifier: plugin.specifier }),
    try: () => import(plugin.specifier),
  }).pipe(Effect.flatMap(Schema.decodeUnknownEffect(JsPlugin)));

  return Object.entries(loaded.default.rules).map(([name, { meta = {} }]) => ({
    name: `${plugin.name}/${name}`,
    reason: reasonFromPlugin(meta),
    scope: plugin.name,
  }));
});

const hasExpectedOptions = (
  expected: readonly RuleOptions[],
  found: Pick<RuleOptions, "name" | "options"> & { readonly zone: string }
) =>
  expected
    .filter(({ name }) => name === found.name)
    .filter(({ zones }) => zones?.includes(found.zone) ?? true)
    .every(({ options }) => Equal.equals(options, found.options));

export const oxlintOff = Effect.fnUntraced(function* (
  samples: Readonly<Record<string, string>>,
  ruleOptions: readonly RuleOptions[]
) {
  const config = yield* runJson(Config, "vp lint --print-config");

  const nativeRules = yield* runJson(NativeRules, "vp lint --rules -f json");

  const pluginRules = yield* Effect.forEach(config.jsPlugins, rulesOfPlugin, {
    concurrency: "unbounded",
  });

  const basePlugins = [
    "eslint",
    ...config.plugins,
    ...config.jsPlugins.map(({ name }) => name),
  ];

  const available: AvailableRule[] = [
    ...nativeRules.map(({ category, scope, value }) => ({
      byCategory: basePlugins.includes(dashed(scope))
        ? config.categories[category]
        : undefined,
      name: scope === "eslint" ? value : `${dashed(scope)}/${value}`,
      scope: dashed(scope),
    })),
    ...pluginRules.flat(),
  ];

  const layers = [
    { excludeFiles: [], files: ["**"], plugins: [], rules: config.rules },
    ...config.overrides,
  ].map(({ excludeFiles = [], files, plugins, rules }) => ({
    covers: createFilter(files, excludeFiles, { resolve: false }),
    plugins: [...basePlugins, ...(plugins ?? [])],
    rules: new Map(
      Object.entries(rules).map(([name, setting]) => [
        name.replace(/^[^/]+(?=\/)/u, dashed),
        setting,
      ])
    ),
  }));

  const off = Object.entries(samples).flatMap(([zone, sample]) => {
    const active = layers.filter(({ covers }) => covers(sample));

    const settingOf = ({ byCategory, name, scope }: AvailableRule) =>
      active
        .findLast(
          ({ plugins, rules }) => plugins.includes(scope) && rules.has(name)
        )
        ?.rules.get(name) ?? byCategory;

    return available.flatMap((rule) => {
      const { name, reason } = rule;
      const [severity, ...options] = [settingOf(rule)].flat();

      if (severity !== "deny" && severity !== "warn") {
        return [{ name, reason, zone }];
      }

      return hasExpectedOptions(ruleOptions, { name, options, zone })
        ? []
        : [{ name: `${name} with other options`, zone }];
    });
  });

  return {
    off,
    settings: {
      ignorePatterns: config.ignorePatterns,
      jsPlugins: config.jsPlugins.map(({ name }) => name),
      options: Object.keys(config.options).filter(
        (name) => config.options[name] === true
      ),
      plugins: config.plugins,
    },
  };
});
