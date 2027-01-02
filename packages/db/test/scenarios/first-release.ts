const projectId = "019c0000-0000-7000-8000-000000000001";
const environmentId = "019c0000-0000-7000-8000-000000000002";
const flagId = "019c0000-0000-7000-8000-000000000003";
const sdkKeyId = "019c0000-0000-7000-8000-000000000004";
const userId = "ann";
const revision = 1;

const named = (key: string, name: string) => ({ key, name });

const created = { created_at: Date.UTC(2026, 11, 24, 12) };
const saved = { environment_id: environmentId, flag_id: flagId, revision };

/** One row for every table of the first release, with all of its columns. A row comes after the rows that it points to. */
export const rowsOfFirstRelease = {
  louver_projects: { id: projectId, ...named("kiosk", "Kiosk"), ...created },
  louver_environments: {
    id: environmentId,
    project_id: projectId,
    ...named("production", "Production"),
    version: 2,
    admins_only: 1,
    ...created,
  },
  louver_members: { project_id: projectId, user_id: userId, role: "editor" },
  louver_sdk_keys: {
    id: sdkKeyId,
    environment_id: environmentId,
    kind: "server",
    name: "Shop",
    secret_hash: "hash",
    last_characters: "abcd",
    ...created,
  },
  louver_flags: {
    id: flagId,
    project_id: projectId,
    ...named("checkout", "Checkout"),
    description: "The new checkout",
    client_side: 1,
    salt: "salt",
    variants: '[{"id":"on","value":true},{"id":"off","value":false}]',
    default_variants: '{"on":"on","off":"off"}',
    revision,
    ...created,
  },
  louver_flag_revisions: {
    ...saved,
    config:
      '{"on":true,"offVariant":"off","targets":[],"rules":[],"fallthrough":{"type":"variant","variant":"on"}}',
    actor_id: userId,
    ...created,
  },
  louver_flag_configs: saved,
  louver_audit_events: {
    id: "019c0000-0000-7000-8000-000000000005",
    actor_id: userId,
    project_id: projectId,
    environment_id: environmentId,
    event: `{"_tag":"flagConfig.saved","projectId":"${projectId}","environmentId":"${environmentId}","flagId":"${flagId}","revision":1}`,
    ...created,
  },
};
