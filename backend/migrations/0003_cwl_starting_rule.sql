-- 0003: the starting "Which clan" rule (S13, R29). Master 1 takes Town Hall 18
-- only; Master 2 and Master 3 take every level from 8 to 18.

INSERT INTO cwl_guide (league, town_hall)
SELECT 'Master 1', 18;

INSERT INTO cwl_guide (league, town_hall)
SELECT league, level
FROM (VALUES ('Master 2'), ('Master 3')) AS leagues (league)
CROSS JOIN generate_series(8, 18) AS levels (level);
