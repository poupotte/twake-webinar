-- Two roles: twake_bbb_owner owns the schema and migrates it, twake_bbb
-- serves the requests and owns nothing, so row level security always holds it.
CREATE ROLE twake_bbb_owner LOGIN PASSWORD 'twake_bbb_owner';
CREATE ROLE twake_bbb LOGIN PASSWORD 'twake_bbb';
CREATE DATABASE twake_bbb OWNER twake_bbb_owner;
