UPDATE `louver_sessions`
SET `ip_address` = NULL, `user_agent` = NULL
WHERE `ip_address` IS NOT NULL OR `user_agent` IS NOT NULL;
