BEGIN;

-- Match fresh installations while preserving any independently edited tips.
UPDATE creature_tips AS tip
   SET content = known.current_text
  FROM creature_profiles AS profile
  JOIN (VALUES
    ('iguanodon', 1, '앞발 엄지의 뾰족한 가시를 표현해요.', '길게 뻗은 꼬리와 목의 흐름을 먼저 살펴보세요.'),
    ('iguanodon', 2, '긴 꼬리가 몸의 균형을 잡는 모습을 살펴봐요.', '앞발 엄지의 뾰족한 가시를 빠뜨리지 않도록 그려요.'),
    ('stegosaurus', 1, '목부터 꼬리까지 이어지는 골판의 크기 변화를 표현해요.', '등 위의 커다란 골판을 앞뒤 크기 변화에 맞춰 그려요.'),
    ('stegosaurus', 2, '꼬리 끝에 있는 네 개의 긴 가시를 빠뜨리지 않아요.', '꼬리 끝의 긴 가시와 짧고 둥근 머리를 살펴보세요.'),
    ('triceratops', 1, '세 개의 뿔과 넓은 목 방패를 먼저 그려요.', '얼굴의 세 뿔과 머리 뒤의 넓은 목 방패를 먼저 그려요.'),
    ('triceratops', 2, '무거운 몸을 받치는 네 다리를 굵고 튼튼하게 표현해요.', '몸을 받치는 네 다리를 굵고 튼튼하게 표현해 보세요.')
  ) AS known(slug, tip_order, previous_text, current_text) USING (slug)
 WHERE tip.drawing_id = profile.drawing_id
   AND tip.tip_order = known.tip_order
   AND tip.content = known.previous_text;

COMMIT;
