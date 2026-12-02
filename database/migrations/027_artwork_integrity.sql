BEGIN;

-- Keep the existing numeric IDs unambiguous in myroom's JavaScript contract.
ALTER TABLE drawings ADD CONSTRAINT chk_drawings_myroom_id_range
    CHECK (drawing_id > 0 AND drawing_id < 1000000000);

ALTER TABLE user_ai_artworks
    ADD COLUMN source_image_id UUID,
    ADD CONSTRAINT uq_ai_artworks_user_source UNIQUE (user_id, source_image_id),
    ADD CONSTRAINT chk_ai_artworks_myroom_id_range
        CHECK (ai_artwork_id BETWEEN 1 AND 9007198254740991),
    ADD CONSTRAINT chk_ai_artworks_image_nonblank CHECK (image_key ~ '[^[:space:]]'),
    ADD CONSTRAINT chk_ai_artworks_new_image_key CHECK (
        source_image_id IS NULL OR image_key = 'ai-artworks/' || user_id || '/' || ai_artwork_id || '.png'
    );

COMMIT;
