/** The columns whose content is in the file that a user downloads. */
export const inFile = {
  louver_access_tokens: "created_at expires_at id last_characters limits name",
  louver_assistants: "connected_at id limits",
  louver_audit_log: "actor_id actor_name created_at event",
  louver_flags: "key maintainer_id name",
  louver_mails: "created_at language link_id user_id",
  louver_members: "project_id role user_id",
  louver_oauth_clients: "name",
  louver_projects: "id key name",
  louver_sessions: "created_at expires_at user_id",
  louver_two_factors: "failed_verification_count locked_until user_id",
  louver_users: "created_at email id name owner two_factor_enabled",
};

/** The columns that let somebody sign in or act for a user, also if Louver has only a hash. They are never in the file. */
export const secret = {
  louver_access_tokens: "secret_hash",
  louver_accounts: "access_token id_token password refresh_token",
  louver_oauth_access_tokens: "token",
  louver_oauth_clients: "client_secret",
  louver_oauth_refresh_tokens: "rotation_replay_response token",
  louver_sdk_keys: "secret_hash",
  louver_sessions: "token",
  louver_two_factors: "backup_codes secret",
  louver_verifications: "identifier",
};

/** The columns that say nothing more about a user: most are about a project or an assistant, and the others are empty, connect two tables, count something, or belong to a secret. */
export const notInFile = {
  louver_access_tokens: "user_id",
  louver_accounts:
    "access_token_expires_at account_id created_at id provider_id refresh_token_expires_at scope updated_at user_id",
  louver_assistants: "client_id user_id",
  louver_attributes: "attribute kind last_sent_at project_id type value",
  louver_audit_events: "actor_id created_at environment_id event id project_id",
  louver_audit_log: "environment_id id project_id subject",
  louver_entered_attributes: "attribute kind project_id type value",
  louver_entry_times: "id times",
  louver_environments:
    "admins_only created_at id key name project_id version version_id",
  louver_flag_configs: "environment_id flag_id revision",
  louver_flag_revisions:
    "actor_id config created_at environment_id flag_id key_deleted_at revision",
  louver_flags:
    "client_side created_at default_variants description id project_id revision salt tags variants",
  louver_mail_brand: "dark_logo id light_logo name",
  louver_mails: "attempts due_at id tried_with",
  louver_migrations: "applied_at name",
  louver_oauth_access_tokens:
    "authorization_code_id client_id confirmation created_at expires_at id reference_id refresh_id requested_user_info_claims resources revoked scopes session_id user_id",
  louver_oauth_client_assertions: "expires_at id",
  louver_oauth_client_resources: "client_id created_at id metadata resource_id",
  louver_oauth_clients:
    "application_type backchannel_logout_session_required backchannel_logout_uri client_credentials_scopes client_discovery_id client_id contacts created_at disabled dpop_bound_access_tokens enable_end_session grant_types icon id jwks jwks_uri metadata policy post_logout_redirect_uris redirect_uris reference_id require_pkce response_types scopes skip_consent software_id software_statement software_version subject_type token_endpoint_auth_method tos updated_at uri user_id",
  louver_oauth_consents:
    "client_id created_at id reference_id requested_user_info_claims resources scopes updated_at user_id",
  louver_oauth_refresh_tokens:
    "auth_time authorization_code_id client_id confirmation created_at expires_at id reference_id requested_user_info_claims resources revoked rotated_at rotation_replay_expires_at scopes session_id user_id",
  louver_oauth_resources:
    "access_token_ttl allowed_scopes created_at custom_claims disabled dpop_bound_access_tokens_required id identifier metadata name policy_version refresh_token_ttl signing_algorithm signing_key_id updated_at",
  louver_projects: "created_at version_id",
  louver_rate_limits: "count id key last_request",
  louver_sdk_keys: "created_at environment_id id kind last_characters name",
  louver_segment_configs: "environment_id revision segment_id",
  louver_segment_revisions:
    "actor_id config created_at environment_id key_deleted_at revision segment_id",
  louver_segments: "created_at description id key name project_id revision",
  louver_sessions: "id ip_address updated_at user_agent",
  louver_two_factors: "id verified",
  louver_users: "email_verified image updated_at",
  louver_verifications: "created_at expires_at id updated_at value",
};
