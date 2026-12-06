BEGIN;

-- Release only: run via db:migrate --activate-story-records after approval and matching frontend deployment.
-- Match both immutable identifiers. Any missing or mismatched row aborts the entire activation.
DO $activation$
DECLARE
    matched_count integer;
BEGIN
    WITH approved(drawing_id, drawing_code) AS (VALUES
        (10001, 'ch1-1-scene-01'),
        (10002, 'ch1-1-scene-02'),
        (10003, 'ch1-1-scene-03'),
        (10004, 'ch1-1-scene-04'),
        (10005, 'ch1-1-scene-05'),
        (10006, 'ch1-1-scene-06'),
        (10007, 'ch1-2-scene-01-01'),
        (10008, 'ch1-2-scene-02-03'),
        (10009, 'ch1-2-scene-03-01'),
        (10010, 'ch1-2-scene-03-02'),
        (10011, 'ch1-2-scene-04-01'),
        (10012, 'ch1-2-scene-05-01'),
        (10013, 'ch1-2-scene-05-02'),
        (10014, 'ch1-2-scene-05-03'),
        (10015, 'ch1-2-scene-07-01'),
        (10016, 'ch1-2-scene-08-01'),
        (10017, 'ch1-2-scene-08-02'),
        (10018, 'ch1-2-scene-08-03'),
        (10019, 'ch1-2-scene-08-04'),
        (10020, 'ch1-2-scene-08-05'),
        (10021, 'ch1-2-scene-09-01'),
        (10022, 'ch1-2-scene-10-01'),
        (10023, 'ch1-3-scene-01'),
        (10024, 'ch1-3-scene-02'),
        (10025, 'ch1-3-scene-03'),
        (10026, 'ch1-3-scene-04'),
        (10027, 'ch1-3-scene-06'),
        (10028, 'ch1-3-scene-07'),
        (10029, 'ch1-3-scene-08'),
        (10030, 'ch1-3-scene-09'),
        (10031, 'ch1-3-scene-11'),
        (10032, 'ch1-3-scene-12'),
        (10033, 'ch1-3-scene-13'),
        (10034, 'ch1-3-scene-14'),
        (10035, 'ch1-3-scene-15'),
        (10036, 'ch1-3-scene-16'),
        (10037, 'ch1-3-scene-17'),
        (10038, 'ch1-3-scene-18'),
        (10039, 'ch1-3-scene-19'),
        (10040, 'ch2-2-scene-01'),
        (10041, 'ch2-2-scene-02'),
        (10042, 'ch2-2-scene-03'),
        (10043, 'ch2-2-scene-04'),
        (10044, 'ch2-2-scene-05'),
        (10045, 'ch2-3-scene-01'),
        (10046, 'ch2-3-scene-02'),
        (10047, 'ch2-3-scene-03'),
        (10048, 'ch2-3-scene-04'),
        (10049, 'ch2-3-scene-05'),
        (10050, 'ch2-3-scene-06'),
        (10051, 'ch3-1-scene-01'),
        (10052, 'ch3-1-scene-02'),
        (10053, 'ch3-1-scene-03'),
        (10054, 'ch3-1-scene-04'),
        (10055, 'ch3-1-scene-05'),
        (10056, 'ch3-1-scene-06'),
        (10057, 'ch3-2-scene-01'),
        (10058, 'ch3-2-scene-02'),
        (10059, 'ch3-2-scene-03'),
        (10060, 'ch3-2-scene-05'),
        (10061, 'ch3-2-scene-06'),
        (10062, 'ch3-3-scene-01'),
        (10063, 'ch3-3-scene-03a'),
        (10064, 'ch3-3-scene-04'),
        (10065, 'ch3-3-scene-05'),
        (10066, 'ch3-3-scene-06')
    ), activated AS (
        UPDATE drawings AS d
           SET catalog_only = false
          FROM approved AS a
         WHERE d.drawing_id = a.drawing_id AND d.drawing_code = a.drawing_code
        RETURNING d.drawing_id
    )
    SELECT count(*) INTO matched_count FROM activated;

    IF matched_count <> 66 THEN
        RAISE EXCEPTION 'Story record activation matched % of 66 required drawing IDs and codes', matched_count;
    END IF;
END;
$activation$;

COMMIT;
