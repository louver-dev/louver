CREATE TABLE "louver_oauth_client_assertions" (
	"id" text PRIMARY KEY,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "louver_oauth_client_resources" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL,
	"resource_id" text NOT NULL,
	"metadata" text,
	"created_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "louver_oauth_clients" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL UNIQUE,
	"client_discovery_id" text,
	"client_secret" text,
	"name" text,
	"uri" text,
	"icon" text,
	"tos" text,
	"policy" text,
	"contacts" text,
	"software_id" text,
	"software_version" text,
	"software_statement" text,
	"application_type" text,
	"redirect_uris" text NOT NULL,
	"post_logout_redirect_uris" text,
	"backchannel_logout_uri" text,
	"backchannel_logout_session_required" boolean,
	"token_endpoint_auth_method" text,
	"jwks" text,
	"jwks_uri" text,
	"grant_types" text,
	"response_types" text,
	"scopes" text,
	"client_credentials_scopes" text,
	"subject_type" text,
	"disabled" boolean,
	"skip_consent" boolean,
	"enable_end_session" boolean,
	"require_pkce" boolean,
	"dpop_bound_access_tokens" boolean,
	"reference_id" text,
	"metadata" text,
	"user_id" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "louver_oauth_resources" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"access_token_ttl" integer,
	"refresh_token_ttl" integer,
	"signing_algorithm" text,
	"signing_key_id" text,
	"allowed_scopes" text,
	"custom_claims" text,
	"dpop_bound_access_tokens_required" boolean,
	"disabled" boolean,
	"policy_version" integer,
	"metadata" text,
	"created_at" timestamp with time zone,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "louver_assistants" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL,
	"user_id" text NOT NULL,
	"connected_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "louver_oauth_access_tokens" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL,
	"user_id" text NOT NULL,
	"reference_id" text,
	"scopes" text NOT NULL,
	"resources" text,
	"requested_user_info_claims" text,
	"created_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL UNIQUE,
	"session_id" text,
	"authorization_code_id" text NOT NULL,
	"confirmation" text,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked" timestamp with time zone,
	"refresh_id" text
);
--> statement-breakpoint
CREATE TABLE "louver_oauth_consents" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL,
	"user_id" text NOT NULL,
	"reference_id" text,
	"scopes" text NOT NULL,
	"resources" text,
	"requested_user_info_claims" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "louver_oauth_refresh_tokens" (
	"id" text PRIMARY KEY,
	"client_id" text NOT NULL,
	"user_id" text NOT NULL,
	"reference_id" text,
	"scopes" text NOT NULL,
	"resources" text,
	"requested_user_info_claims" text,
	"created_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL UNIQUE,
	"session_id" text,
	"authorization_code_id" text NOT NULL,
	"confirmation" text,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked" timestamp with time zone,
	"auth_time" timestamp with time zone,
	"rotated_at" timestamp with time zone,
	"rotation_replay_response" text,
	"rotation_replay_expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "louver_oauth_client_resources_client_resource_unique" ON "louver_oauth_client_resources" ("client_id","resource_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_client_resources_resource_idx" ON "louver_oauth_client_resources" ("resource_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_clients_user_idx" ON "louver_oauth_clients" ("user_id");--> statement-breakpoint
CREATE INDEX "louver_assistants_client_idx" ON "louver_assistants" ("client_id");--> statement-breakpoint
CREATE INDEX "louver_assistants_user_idx" ON "louver_assistants" ("user_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_access_tokens_client_idx" ON "louver_oauth_access_tokens" ("client_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_access_tokens_code_idx" ON "louver_oauth_access_tokens" ("authorization_code_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_access_tokens_refresh_idx" ON "louver_oauth_access_tokens" ("refresh_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_access_tokens_session_idx" ON "louver_oauth_access_tokens" ("session_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_access_tokens_user_idx" ON "louver_oauth_access_tokens" ("user_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_consents_client_idx" ON "louver_oauth_consents" ("client_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_consents_user_idx" ON "louver_oauth_consents" ("user_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_refresh_tokens_client_idx" ON "louver_oauth_refresh_tokens" ("client_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_refresh_tokens_code_idx" ON "louver_oauth_refresh_tokens" ("authorization_code_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_refresh_tokens_session_idx" ON "louver_oauth_refresh_tokens" ("session_id");--> statement-breakpoint
CREATE INDEX "louver_oauth_refresh_tokens_user_idx" ON "louver_oauth_refresh_tokens" ("user_id");--> statement-breakpoint
ALTER TABLE "louver_oauth_client_resources" ADD CONSTRAINT "louver_oauth_client_resources_Vx6ze2bu20so_fkey" FOREIGN KEY ("client_id") REFERENCES "louver_oauth_clients"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_client_resources" ADD CONSTRAINT "louver_oauth_client_resources_Sc74JB5Rraku_fkey" FOREIGN KEY ("resource_id") REFERENCES "louver_oauth_resources"("identifier") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_clients" ADD CONSTRAINT "louver_oauth_clients_user_id_louver_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "louver_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_assistants" ADD CONSTRAINT "louver_assistants_client_id_louver_oauth_clients_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "louver_oauth_clients"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_assistants" ADD CONSTRAINT "louver_assistants_user_id_louver_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "louver_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_access_tokens" ADD CONSTRAINT "louver_oauth_access_tokens_4mOLGYRQak1u_fkey" FOREIGN KEY ("client_id") REFERENCES "louver_oauth_clients"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_access_tokens" ADD CONSTRAINT "louver_oauth_access_tokens_user_id_louver_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "louver_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_access_tokens" ADD CONSTRAINT "louver_oauth_access_tokens_session_id_louver_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "louver_sessions"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "louver_oauth_access_tokens" ADD CONSTRAINT "louver_oauth_access_tokens_vvnzViFMNLsm_fkey" FOREIGN KEY ("refresh_id") REFERENCES "louver_oauth_refresh_tokens"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_consents" ADD CONSTRAINT "louver_oauth_consents_OgTL1pjkf5Bi_fkey" FOREIGN KEY ("client_id") REFERENCES "louver_oauth_clients"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_consents" ADD CONSTRAINT "louver_oauth_consents_user_id_louver_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "louver_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_refresh_tokens" ADD CONSTRAINT "louver_oauth_refresh_tokens_R24HvlrMqZR7_fkey" FOREIGN KEY ("client_id") REFERENCES "louver_oauth_clients"("client_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_refresh_tokens" ADD CONSTRAINT "louver_oauth_refresh_tokens_user_id_louver_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "louver_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "louver_oauth_refresh_tokens" ADD CONSTRAINT "louver_oauth_refresh_tokens_session_id_louver_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "louver_sessions"("id") ON DELETE SET NULL;