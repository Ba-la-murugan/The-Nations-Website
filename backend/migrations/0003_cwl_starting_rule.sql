-- Migration 0003: Default "Which CWL clan?" placement rules.
--
-- What this file inserts:
-- - Master 1 accepts Town Hall 18 only.
-- - Master 2 and Master 3 accept every Town Hall level from 8 through 18.

INSERT INTO cwl_guide (league, town_hall)
SELECT 'Master 1', 18;

INSERT INTO cwl_guide (league, town_hall)
SELECT league, level
FROM (VALUES ('Master 2'), ('Master 3')) AS leagues (league)
CROSS JOIN generate_series(8, 18) AS levels (level);
