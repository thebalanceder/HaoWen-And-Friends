-- One-off (#78): rows written before the fix hold jsonb STRING scalars ("{\"reason\":...}") instead of
-- objects/arrays. Unwrap them in place. Idempotent: run once in the Supabase SQL editor on each live DB.
begin;
update messages       set ai_json    = (ai_json #>> '{}')::jsonb    where jsonb_typeof(ai_json) = 'string';
update activity_log   set before     = (before #>> '{}')::jsonb     where jsonb_typeof(before) = 'string';
update activity_log   set after      = (after #>> '{}')::jsonb      where jsonb_typeof(after) = 'string';
update setup_sessions set transcript = (transcript #>> '{}')::jsonb where jsonb_typeof(transcript) = 'string';
update setup_sessions set draft      = (draft #>> '{}')::jsonb      where jsonb_typeof(draft) = 'string';
commit;
