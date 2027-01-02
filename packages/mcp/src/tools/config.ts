import * as Schema from "effect/Schema";

const variant = Schema.String.annotate({
  description: "The id of a variant of the flag.",
});

const kind = Schema.String.annotate({
  description:
    'The part of the context of the app that this is about. Almost always "user".',
});

const test = Schema.Union([
  Schema.Struct({ operator: Schema.Literal("exists") }),
  Schema.Struct({
    operator: Schema.Literal("in"),
    values: Schema.Array(
      Schema.Union([Schema.Boolean, Schema.Finite, Schema.String])
    ),
  }),
  Schema.Struct({
    operator: Schema.Literals(["contains", "endsWith", "startsWith"]),
    values: Schema.Array(Schema.String),
  }),
  Schema.Struct({
    operator: Schema.Literals([
      "greaterThan",
      "greaterThanOrEqual",
      "lessThan",
      "lessThanOrEqual",
    ]),
    value: Schema.Finite,
  }),
]).annotate({
  description:
    'How to test the attribute. For example {"operator": "in", "values": ["DE", "AT"]}, {"operator": "endsWith", "values": ["@example.com"]}, {"operator": "greaterThan", "value": 17} or {"operator": "exists"}. With several values, one match is enough. Upper and lower case matter.',
});

const attributeCondition = Schema.Struct({
  kind,
  test,
  attribute: Schema.String.annotate({
    description:
      'The name of the attribute, for example "country", or "key" for the id of the user.',
  }),
  negate: Schema.Boolean.annotate({
    description:
      'True turns the test around. An attribute that the user does not have matches neither way, except with the operator "exists".',
  }),
  type: Schema.Literal("attribute"),
}).annotate({
  description:
    'For example {"type": "attribute", "kind": "user", "attribute": "country", "negate": false, "test": {"operator": "in", "values": ["DE"]}}.',
});

const conditions = Schema.Array(
  Schema.Union([
    attributeCondition,
    Schema.Struct({
      negate: Schema.Boolean.annotate({
        description: "True matches everybody who is not in the segment.",
      }),
      segment: Schema.String.annotate({
        description: "The key of the segment. Call list_segments to find it.",
      }),
      type: Schema.Literal("segment"),
    }).annotate({
      description:
        'For example {"type": "segment", "segment": "beta-testers", "negate": false}.',
    }),
  ])
).annotate({ description: "All conditions must hold." });

const serve = Schema.Union([
  Schema.Struct({ type: Schema.Literal("variant"), variant }),
  Schema.Struct({
    kind,
    split: Schema.Array(
      Schema.Struct({
        variant,
        weight: Schema.Finite.annotate({
          description:
            "A whole number of thousandths of a percent: 1000 is 1 percent, 50000 is 50 percent. The weights of a split must add up to 100000.",
        }),
      })
    ),
    type: Schema.Literal("rollout"),
  }),
]).annotate({
  description:
    'What to serve. One variant for everybody: {"type": "variant", "variant": "on"}. A gradual rollout, here for 10 percent of the users: {"type": "rollout", "kind": "user", "split": [{"variant": "on", "weight": 10000}, {"variant": "off", "weight": 90000}]}. Each user keeps their variant. To extend a rollout, raise the weight and keep the order of the split, so that nobody who has the variant loses it.',
});

const preferIds =
  "In keys and values, use ids that the app already sends instead of emails, because the history keeps them.";

/** The shape of a configuration, described for an assistant. The server checks the values, so that an assistant learns what to correct. */
export const Config = Schema.Struct({
  fallthrough: serve,
  offVariant: Schema.String.annotate({
    description: "The id of the variant that everybody gets while on is false.",
  }),
  on: Schema.Boolean.annotate({
    description: "False serves offVariant to everybody.",
  }),
  rules: Schema.Array(
    Schema.Struct({
      id: Schema.String.annotate({
        description:
          'Any text that no other rule of this configuration has, for example "germany". Do not put the id, name or email of a user in it.',
      }),
      conditions,
      serve,
    })
  ).annotate({
    description:
      "Louver checks the rules in order. The first rule that matches decides.",
  }),
  targets: Schema.Array(
    Schema.Struct({
      keys: Schema.Array(Schema.String).annotate({
        description: "The ids of the users in the app.",
      }),
      kind,
      variant,
    })
  ).annotate({
    description:
      'Single users who always get one variant while the flag is on, for example [{"kind": "user", "keys": ["4711"], "variant": "on"}]. Targets go before rules.',
  }),
}).annotate({
  description: `The whole configuration. While the flag is on, Louver checks targets first, then rules. Everybody else gets the fallthrough. ${preferIds}`,
});

const lists = Schema.Array(
  Schema.Struct({
    keys: Schema.Array(Schema.String).annotate({
      description: "The ids of the users in the app.",
    }),
    kind,
  })
);

/** The shape of who is in a segment, described for an assistant. */
export const SegmentConfig = Schema.Struct({
  excluded: lists.annotate({
    description:
      "Single users who are never in the segment, even if a rule matches them.",
  }),
  included: lists.annotate({
    description:
      'Single users who are in the segment, for example [{"kind": "user", "keys": ["4711", "4712"]}].',
  }),
  rules: Schema.Array(
    Schema.Struct({
      conditions: Schema.Array(attributeCondition).annotate({
        description: "All conditions of a rule must hold.",
      }),
    })
  ).annotate({
    description:
      "A user who matches one of the rules is in the segment. A rule without conditions matches everybody.",
  }),
}).annotate({ description: `Everybody who is in the segment. ${preferIds}` });
