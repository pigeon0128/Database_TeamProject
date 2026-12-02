BEGIN;

CREATE VIEW v_gallery_artworks AS
SELECT saved.user_id, saved.drawing_id, NULL::bigint AS ai_artwork_id,
       d.title, p.slug,
       CASE WHEN p.drawing_id IS NULL THEN 'story' ELSE 'creature' END AS kind,
       saved.image_key, d.chapter_id, d.drawing_order
FROM v_best_saved_artworks saved JOIN drawings d USING (drawing_id)
LEFT JOIN creature_profiles p USING (drawing_id)
UNION ALL
SELECT user_id, NULL, ai_artwork_id, title, NULL, 'ai', image_key, NULL, NULL
FROM user_ai_artworks;

-- These superkeys let a foreign key verify the existing owner's identity.
ALTER TABLE play_records ADD CONSTRAINT uq_play_record_ownership UNIQUE (record_id, user_id, drawing_id);
ALTER TABLE user_ai_artworks ADD CONSTRAINT uq_ai_artwork_owner UNIQUE (user_id, ai_artwork_id);
ALTER TABLE user_stored_objects ADD CONSTRAINT uq_stored_object_owner UNIQUE (user_id, object_id);
DROP INDEX idx_user_ai_artworks_user;
DROP INDEX idx_user_stored_objects_user;

-- A regular exhibit follows the user's drawing rather than a specific image file.
-- The record is an ownership witness and can change in the same transaction as artwork replacement.
CREATE TABLE gallery_drawing_exhibits (
    user_id bigint NOT NULL REFERENCES user_myrooms(user_id) ON DELETE CASCADE,
    drawing_id bigint NOT NULL,
    witness_record_id bigint NOT NULL UNIQUE,
    PRIMARY KEY (user_id, drawing_id),
    FOREIGN KEY (witness_record_id, user_id, drawing_id)
        REFERENCES play_records(record_id, user_id, drawing_id),
    FOREIGN KEY (witness_record_id) REFERENCES user_artworks(record_id) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE myroom_placements (
    user_id bigint NOT NULL REFERENCES user_myrooms(user_id) ON DELETE CASCADE,
    placement_id varchar(64) NOT NULL CHECK (placement_id ~ '^[a-zA-Z0-9_-]{1,64}$'),
    position_order smallint NOT NULL CHECK (position_order BETWEEN 1 AND 40),
    object_type text NOT NULL CHECK (object_type IN ('frame', 'easel', 'chair', 'table', 'plant', 'colored')),
    x numeric NOT NULL CHECK (x BETWEEN -12 AND 12),
    y numeric NOT NULL CHECK (y BETWEEN 0 AND 5),
    z numeric NOT NULL CHECK (z BETWEEN -12 AND 12),
    rotation numeric NOT NULL CHECK (rotation BETWEEN -1.576 AND 6.284),
    scale numeric NOT NULL,
    wall text CHECK (wall IN ('back', 'left', 'right', 'front')),
    drawing_id bigint,
    ai_artwork_id bigint,
    stored_object_id bigint CHECK (stored_object_id BETWEEN 1 AND 9007199254740991),
    PRIMARY KEY (user_id, placement_id),
    UNIQUE (user_id, position_order),
    FOREIGN KEY (user_id, drawing_id) REFERENCES gallery_drawing_exhibits(user_id, drawing_id),
    FOREIGN KEY (user_id, ai_artwork_id) REFERENCES user_ai_artworks(user_id, ai_artwork_id),
    FOREIGN KEY (user_id, stored_object_id) REFERENCES user_stored_objects(user_id, object_id),
    CHECK ((object_type = 'frame') = (wall IS NOT NULL)),
    CHECK ((object_type = 'colored') = (stored_object_id IS NOT NULL)),
    CHECK (num_nonnulls(drawing_id, ai_artwork_id) <= 1),
    CHECK (num_nonnulls(drawing_id, ai_artwork_id) = 0 OR object_type IN ('frame', 'easel')),
    CHECK (CASE WHEN object_type = 'colored' THEN
        scale BETWEEN 0.5 - 1e-9 AND 2.5 + 1e-9 AND abs(scale * 10 - round(scale * 10)) < 1e-6
        ELSE scale = 1 END),
    CHECK (CASE object_type WHEN 'frame' THEN true WHEN 'colored' THEN y IN (0, 0.95) ELSE y = 0 END)
);

-- Original rows with unknown references or values that cannot round-trip are retained verbatim.
CREATE TABLE myroom_legacy_layouts (
    user_id bigint PRIMARY KEY REFERENCES user_myrooms(user_id) ON DELETE CASCADE,
    layout jsonb NOT NULL,
    migration_sqlstate text NOT NULL CHECK (migration_sqlstate ~ '^[A-Z0-9]{5}$')
);

CREATE VIEW v_myroom_placement_layout AS
SELECT user_id, jsonb_build_object('objects', jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id', placement_id, 'type', object_type, 'position', jsonb_build_object('x', x, 'y', y, 'z', z),
    'rotation', rotation, 'scale', scale, 'wall', wall,
    'artworkDrawingId', coalesce(drawing_id, ai_artwork_id + 1000000000),
    'storedObjectId', stored_object_id
)) ORDER BY position_order)) AS layout
FROM myroom_placements GROUP BY user_id;

CREATE VIEW v_myroom_state AS
SELECT room.user_id, room.revision, room.updated_at,
       coalesce(legacy.layout, placement.layout, '{"objects":[]}'::jsonb) AS layout
FROM user_myrooms room LEFT JOIN myroom_legacy_layouts legacy USING (user_id)
LEFT JOIN v_myroom_placement_layout placement USING (user_id);

-- Called in the API's revision transaction after validation. During migration a per-room
-- savepoint lets a legacy row survive intact if it cannot be represented losslessly.
CREATE FUNCTION set_myroom_placements(owner_id bigint, incoming jsonb) RETURNS void
LANGUAGE plpgsql AS $function$
DECLARE
    reconstructed jsonb;
BEGIN
    DELETE FROM myroom_placements WHERE user_id = owner_id;

    INSERT INTO gallery_drawing_exhibits (user_id, drawing_id, witness_record_id)
    SELECT best.user_id, best.drawing_id, best.record_id FROM v_best_saved_artworks best
    WHERE best.user_id = owner_id AND best.drawing_id IN (
        SELECT (entry->>'artworkDrawingId')::bigint
        FROM jsonb_array_elements(incoming->'objects') entry
    )
    ON CONFLICT (user_id, drawing_id) DO NOTHING;

    INSERT INTO myroom_placements
        (user_id, placement_id, position_order, object_type, x, y, z, rotation, scale, wall,
         drawing_id, ai_artwork_id, stored_object_id)
    SELECT owner_id, entry->>'id', ordinal, entry->>'type',
        (entry#>>'{position,x}')::numeric, (entry#>>'{position,y}')::numeric, (entry#>>'{position,z}')::numeric,
        (entry->>'rotation')::numeric, (entry->>'scale')::numeric, entry->>'wall',
        CASE WHEN art.id < 1000000000 THEN art.id END,
        CASE WHEN art.id >= 1000000000 THEN art.id - 1000000000 END,
        (entry->>'storedObjectId')::bigint
    FROM jsonb_array_elements(incoming->'objects') WITH ORDINALITY item(entry, ordinal)
    CROSS JOIN LATERAL (SELECT (entry->>'artworkDrawingId')::bigint) art(id);

    SELECT layout INTO reconstructed FROM v_myroom_placement_layout WHERE user_id = owner_id;
    IF coalesce(reconstructed, '{"objects":[]}'::jsonb) IS DISTINCT FROM incoming THEN
        RAISE invalid_parameter_value USING MESSAGE = 'MyRoom placement layout did not round-trip exactly';
    END IF;

    DELETE FROM gallery_drawing_exhibits exhibit
    WHERE exhibit.user_id = owner_id AND NOT EXISTS (
        SELECT 1 FROM myroom_placements placement
        WHERE placement.user_id = exhibit.user_id AND placement.drawing_id = exhibit.drawing_id
    );
    DELETE FROM myroom_legacy_layouts WHERE user_id = owner_id;
END
$function$;

CREATE FUNCTION refresh_gallery_drawing_witness() RETURNS trigger LANGUAGE plpgsql AS $trigger$
BEGIN
    UPDATE gallery_drawing_exhibits exhibit SET witness_record_id = NEW.record_id
    FROM play_records record
    WHERE record.record_id = NEW.record_id AND (record.user_id, record.drawing_id) = (exhibit.user_id, exhibit.drawing_id)
      AND NOT EXISTS (SELECT 1 FROM user_artworks artwork WHERE artwork.record_id = exhibit.witness_record_id);
    RETURN NEW;
END
$trigger$;
CREATE TRIGGER user_artworks_refresh_gallery_witness
AFTER INSERT ON user_artworks FOR EACH ROW EXECUTE FUNCTION refresh_gallery_drawing_witness();

DO $verify$
DECLARE
    room record;
BEGIN
    FOR room IN SELECT user_id, layout FROM user_myrooms LOOP
        BEGIN
            PERFORM set_myroom_placements(room.user_id, room.layout);
        EXCEPTION WHEN data_exception OR integrity_constraint_violation THEN
            INSERT INTO myroom_legacy_layouts VALUES (room.user_id, room.layout, SQLSTATE);
        END;
    END LOOP;

    IF EXISTS (
        SELECT 1 FROM user_myrooms old_room JOIN v_myroom_state rebuilt USING (user_id)
        WHERE old_room.layout IS DISTINCT FROM rebuilt.layout
    ) THEN
        RAISE EXCEPTION 'MyRoom migration failed the PostgreSQL JSONB round-trip check';
    END IF;
END
$verify$;

ALTER TABLE user_myrooms DROP COLUMN layout;

COMMIT;
