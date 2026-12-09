-- Two roles: twake_webinar_owner owns the schema and migrates it, twake_webinar
-- serves the requests and owns nothing, so row level security always holds it.
CREATE ROLE twake_webinar_owner LOGIN PASSWORD 'twake_webinar_owner';
CREATE ROLE twake_webinar LOGIN PASSWORD 'twake_webinar';
CREATE DATABASE twake_webinar OWNER twake_webinar_owner;
