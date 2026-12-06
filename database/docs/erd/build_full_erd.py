"""DOROLAND Full ERD (가로 레이아웃 편집본) 생성기.

python database/docs/erd/build_full_erd.py
  → database/docs/erd/doroland-full-erd.svg  (편집·확대용)
  → PNG 는 같은 폴더에서 Edge/Chrome 헤드리스로 SVG 를 찍는다 (README 참고).

표기 규칙 (원본 편집본과 같다):
  - 표 이름 아래 컬럼은 DB 순서 그대로, 오른쪽에 타입. PK 컬럼은 굵게.
  - PK 기본키 · FK 외래키 · U1/U2 는 같은 번호끼리 한 UNIQUE 제약.
  - 연결선 하나 = 물리 FK 하나. 화살표는 참조 대상(부모) 쪽을 가리킨다.
  - 굵은 테두리는 여러 표가 참조하는 중심 표.
"""
from __future__ import annotations

from html import escape
from pathlib import Path

OUT = Path(__file__).with_name("doroland-full-erd.svg")

W, H = 2000, 1125
MONO = "Consolas, 'D2Coding', 'Courier New', monospace"
SANS = "'Malgun Gothic', 'Segoe UI', sans-serif"

HEADER_H = 28
ROW_H = 15
PAD = 5

# 영역: 이름, x, y, w, h, 바탕, 테두리, 표 머리 바탕, 글자
GROUPS = {
    "account": ("계정 및 설정", 34, 92, 434, 250, "#eef4fb", "#d3e1f2", "#dbe7f5", "#28496f"),
    "shop": ("상점 및 셀 거래", 34, 354, 434, 454, "#fbf4e9", "#efdfc4", "#f2e3c9", "#7f5217"),
    "play": ("플레이 기록 및 작품", 490, 92, 645, 293, "#f3f2fb", "#e0ddf3", "#e5e2f6", "#433786"),
    "room": ("마이룸 및 3D 수납", 490, 397, 645, 411, "#edf5f7", "#d4e6ec", "#d9eaf0", "#255b6b"),
    "content": ("콘텐츠 및 도감", 1156, 92, 810, 716, "#edf6ef", "#d3e8d8", "#dcebdf", "#2a5a35"),
    "view": ("VIEW 및 마이그레이션 관리", 34, 820, 1932, 262, "#f3f4f6", "#e1e4e8", "#e6e8ec", "#333d4b"),
}

# 표: 이름 → (영역, x, y, w, 중심 표?, [(컬럼, 표시, 타입)])
T: dict[str, tuple] = {}


def table(name, group, x, y, w, cols, hub=False, view=False):
    T[name] = (group, x, y, w, hub, view, cols)


# ── 계정 및 설정
table("user_settings", "account", 50, 152, 206, [
    ("user_id", "PK FK", "bigint"), ("brush_size", "", "smallint"), ("guide_visible", "", "boolean"),
    ("guide_opacity", "", "smallint"), ("smoothing", "", "smallint"), ("fade", "", "smallint"),
    ("updated_at", "", "timestamptz"), ("shortcuts", "", "jsonb")])
table("users", "account", 278, 152, 175, [
    ("user_id", "PK", "bigint"), ("nickname", "U1", "varchar(50)"), ("created_at", "", "timestamptz"),
    ("password_hash", "", "text"), ("cells", "", "integer"), ("grade", "", "smallint")], hub=True)

# ── 상점 및 셀 거래
table("special_brushes", "shop", 50, 425, 206, [
    ("brush_id", "PK", "smallint"), ("slug", "U2", "varchar(20)"), ("name", "", "varchar(20)"),
    ("price", "", "integer"), ("brush_order", "U1", "smallint"), ("category", "", "varchar(20)")])
table("user_brushes", "shop", 278, 425, 175, [
    ("user_id", "PK FK", "bigint"), ("brush_id", "PK FK", "smallint"),
    ("purchased_at", "", "timestamptz"), ("purchased_price", "", "integer")])
table("ai_cell_jobs", "shop", 50, 600, 206, [
    ("request_key", "PK", "uuid"), ("job_type", "", "text"), ("status", "", "text"),
    ("debit_transaction_id", "FK U1", "bigint"), ("refund_transaction_id", "FK U2", "bigint"),
    ("created_at", "", "timestamptz"), ("finished_at", "", "timestamptz")])
table("cell_transactions", "shop", 278, 600, 175, [
    ("transaction_id", "PK", "bigint"), ("user_id", "FK", "bigint"), ("delta", "", "integer"),
    ("transaction_type", "", "text"), ("created_at", "", "timestamptz")])

# ── 플레이 기록 및 작품
table("user_ai_artworks", "play", 508, 158, 192, [
    ("ai_artwork_id", "PK U1", "bigint"), ("user_id", "FK U1 U2", "bigint"), ("title", "", "text"),
    ("image_key", "", "text"), ("created_at", "", "timestamptz"), ("source_image_id", "U2", "uuid")])
table("user_artworks", "play", 716, 158, 190, [
    ("artwork_id", "PK", "bigint"), ("record_id", "FK U1", "bigint"), ("image_key", "", "text"),
    ("created_at", "", "timestamptz")])
table("user_drawing_previews", "play", 748, 280, 158, [
    ("user_id", "PK FK", "bigint"), ("drawing_id", "PK FK", "bigint"), ("record_id", "FK U1", "bigint")])
table("play_records", "play", 924, 158, 192, [
    ("record_id", "PK U1", "bigint"), ("user_id", "FK U1", "bigint"), ("drawing_id", "FK U1", "bigint"),
    ("similarity_score", "", "numeric(5,2)"), ("duration_ms", "", "integer"),
    ("played_at", "", "timestamptz"), ("fill_pct", "", "numeric(5,2)")], hub=True)

# ── 마이룸 및 3D 수납
table("user_myrooms", "room", 508, 445, 182, [
    ("user_id", "PK FK", "bigint"), ("revision", "", "integer"), ("updated_at", "", "timestamptz")])
table("gallery_drawing_exhibits", "room", 718, 445, 190, [
    ("user_id", "PK FK", "bigint"), ("drawing_id", "PK FK", "bigint"),
    ("witness_record_id", "FK U1", "bigint")])
table("user_stored_objects", "room", 940, 445, 176, [
    ("object_id", "PK U1", "bigint"), ("user_id", "FK U1", "bigint"), ("name", "", "text"),
    ("source_model", "", "text"), ("thumbnail", "", "text"), ("spec", "", "jsonb"),
    ("created_at", "", "timestamptz")])
table("myroom_placements", "room", 718, 556, 200, [
    ("user_id", "PK FK U1", "bigint"), ("placement_id", "PK", "varchar(64)"),
    ("position_order", "U1", "smallint"), ("object_type", "", "text"), ("x", "", "numeric"),
    ("y", "", "numeric"), ("z", "", "numeric"), ("rotation", "", "numeric"), ("scale", "", "numeric"),
    ("wall", "", "text"), ("drawing_id", "FK", "bigint"), ("ai_artwork_id", "FK", "bigint"),
    ("stored_object_id", "FK", "bigint")], hub=True)
table("myroom_legacy_layouts", "room", 508, 650, 182, [
    ("user_id", "PK FK", "bigint"), ("layout", "", "jsonb"), ("migration_sqlstate", "", "text")])

# ── 콘텐츠 및 도감
table("drawings", "content", 1176, 158, 235, [
    ("drawing_id", "PK", "bigint"), ("chapter_id", "FK U2", "bigint"), ("title", "", "varchar(100)"),
    ("reference_image_key", "", "text"), ("drawing_order", "U2", "integer"), ("drawing_code", "U1", "text"),
    ("catalog_only", "", "boolean")], hub=True)
table("drawing_targets", "content", 1438, 158, 235, [
    ("target_code", "PK", "varchar(100)"), ("target_type", "", "text"), ("drawing_id", "FK U1", "bigint")])
table("drawing_drafts", "content", 1700, 158, 240, [
    ("user_id", "PK FK", "bigint"), ("draft_key", "PK FK", "varchar(100)"), ("strokes", "", "jsonb"),
    ("name", "", "varchar(20)"), ("saved_at", "", "timestamptz")])
table("creature_profiles", "content", 1176, 385, 235, [
    ("drawing_id", "PK FK", "bigint"), ("slug", "U1", "varchar(40)"), ("category", "", "varchar(10)"),
    ("summary", "", "text")])
table("chapters", "content", 1438, 385, 235, [
    ("chapter_id", "PK", "bigint"), ("title", "", "varchar(100)"), ("chapter_order", "U2", "integer"),
    ("chapter_code", "U1", "text")])
table("creature_facts", "content", 1700, 385, 240, [
    ("drawing_id", "PK FK", "bigint"), ("fact_order", "PK", "smallint"), ("label", "", "varchar(20)"),
    ("content", "", "text")])
table("creature_tips", "content", 1176, 586, 235, [
    ("drawing_id", "PK FK", "bigint"), ("tip_order", "PK", "smallint"), ("content", "", "text")])
table("creature_sources", "content", 1438, 586, 235, [
    ("drawing_id", "PK FK", "bigint"), ("source_order", "PK", "smallint"), ("citation", "", "text"),
    ("url", "", "text")])

# ── VIEW 및 마이그레이션 관리 (한 줄에 9개)
VIEWS = [
    ("v_best_attempts", [("record_id", "bigint"), ("user_id", "bigint"), ("drawing_id", "bigint"),
                         ("grade", "smallint"), ("nickname", "varchar(50)"), ("similarity_score", "numeric(5,2)"),
                         ("duration_ms", "integer"), ("played_at", "timestamptz")]),
    ("v_best_saved_artworks", [("record_id", "bigint"), ("user_id", "bigint"), ("drawing_id", "bigint"),
                               ("similarity_score", "numeric(5,2)"), ("duration_ms", "integer"),
                               ("played_at", "timestamptz"), ("image_key", "text"), ("is_complete", "boolean")]),
    ("v_top_saved_artworks", [("record_id", "bigint"), ("user_id", "bigint"), ("drawing_id", "bigint"),
                              ("similarity_score", "numeric(5,2)"), ("duration_ms", "integer"),
                              ("played_at", "timestamptz"), ("image_key", "text")]),
    ("v_completed_drawings", [("user_id", "bigint"), ("drawing_id", "bigint")]),
    ("v_grade_leaderboard", [("record_id", "bigint"), ("user_id", "bigint"), ("drawing_id", "bigint"),
                             ("grade", "smallint"), ("nickname", "varchar(50)"), ("similarity_score", "numeric(5,2)"),
                             ("duration_ms", "integer"), ("played_at", "timestamptz"), ("image_key", "text"),
                             ("grade_ranking", "bigint")]),
    ("v_gallery_artworks", [("user_id", "bigint"), ("drawing_id", "bigint"), ("ai_artwork_id", "bigint"),
                            ("title", "varchar"), ("slug", "varchar"), ("kind", "text"), ("image_key", "text"),
                            ("chapter_id", "bigint"), ("drawing_order", "integer")]),
    ("v_myroom_placement_layout", [("user_id", "bigint"), ("layout", "jsonb")]),
    ("v_myroom_state", [("user_id", "bigint"), ("revision", "integer"), ("updated_at", "timestamptz"),
                        ("layout", "jsonb")]),
]
VIEW_Y, VIEW_GAP = 866, 10
view_w = (1932 - 32 - VIEW_GAP * 8) / 9
for i, (name, cols) in enumerate(VIEWS):
    table(name, "view", 50 + i * (view_w + VIEW_GAP), VIEW_Y, view_w, [(c, "", t) for c, t in cols], view=True)
table("schema_migrations", "view", 50 + 8 * (view_w + VIEW_GAP), VIEW_Y, view_w,
      [("filename", "PK", "text"), ("applied_at", "", "timestamptz")])


def height(name):
    return HEADER_H + PAD * 2 + ROW_H * len(T[name][6])


def box(name):
    _, x, y, w, *_ = T[name]
    return x, y, w, height(name)


def row_y(name, col):
    _, x, y, w, _, _, cols = T[name]
    i = [c[0] for c in cols].index(col)
    return y + HEADER_H + PAD + ROW_H * i + ROW_H / 2


def left(n):
    return box(n)[0]


def right(n):
    x, _, w, _ = box(n)
    return x + w


def top(n):
    return box(n)[1]


def bottom(n):
    _, y, _, h = box(n)
    return y + h


# ── 물리 FK 30개: (자식 표, 부모 표, 꺾은선 점들). 마지막 점이 부모 표의 테두리(화살촉).
ry = row_y
FKS = [
    # 계정·상점
    ("user_settings", "users", [(right("user_settings"), ry("user_settings", "user_id")), (left("users"), ry("user_settings", "user_id"))]),
    ("user_brushes.user_id", "users", [(365, top("user_brushes")), (365, bottom("users"))]),
    ("user_brushes.brush_id", "special_brushes", [(left("user_brushes"), ry("user_brushes", "brush_id")), (right("special_brushes"), ry("user_brushes", "brush_id"))]),
    ("cell_transactions", "users", [(right("cell_transactions"), ry("cell_transactions", "user_id")), (466, ry("cell_transactions", "user_id")), (466, 262), (right("users"), 262)]),
    ("ai_cell_jobs.debit", "cell_transactions", [(right("ai_cell_jobs"), ry("ai_cell_jobs", "debit_transaction_id")), (left("cell_transactions"), ry("ai_cell_jobs", "debit_transaction_id"))]),
    ("ai_cell_jobs.refund", "cell_transactions", [(right("ai_cell_jobs"), ry("ai_cell_jobs", "refund_transaction_id")), (left("cell_transactions"), ry("ai_cell_jobs", "refund_transaction_id"))]),
    # 사용자 소유 → users (위로 들어오는 선은 바깥 선이 왼쪽에 닿게 해서 서로 엇갈리지 않는다)
    ("drawing_drafts.user_id", "users", [(1716, top("drawing_drafts")), (1716, 100), (404, 100), (404, top("users"))]),
    ("user_stored_objects", "users", [(right("user_stored_objects"), ry("user_stored_objects", "user_id")), (1127, ry("user_stored_objects", "user_id")), (1127, 130), (418, 130), (418, top("users"))]),
    ("play_records.user_id", "users", [(964, top("play_records")), (964, 138), (432, 138), (432, top("users"))]),
    ("user_myrooms", "users", [(right("user_myrooms"), 460), (708, 460), (708, 145), (446, 145), (446, top("users"))]),
    ("user_ai_artworks", "users", [(left("user_ai_artworks"), ry("user_ai_artworks", "user_id")), (right("users"), ry("user_ai_artworks", "user_id"))]),
    # 플레이 기록 및 작품
    ("user_artworks", "play_records", [(right("user_artworks"), ry("user_artworks", "record_id")), (left("play_records"), ry("user_artworks", "record_id"))]),
    ("user_drawing_previews.record_id", "user_artworks", [(830, top("user_drawing_previews")), (830, bottom("user_artworks"))]),
    ("user_drawing_previews.(record,user,drawing)", "play_records", [(right("user_drawing_previews"), 300), (left("play_records"), 300)]),
    ("play_records.drawing_id", "drawings", [(right("play_records"), ry("play_records", "drawing_id")), (left("drawings"), ry("play_records", "drawing_id"))]),
    # 마이룸
    ("gallery.user_id", "user_myrooms", [(left("gallery_drawing_exhibits"), ry("gallery_drawing_exhibits", "user_id")), (right("user_myrooms"), ry("gallery_drawing_exhibits", "user_id"))]),
    ("gallery.witness_record_id", "user_artworks", [(735, top("gallery_drawing_exhibits")), (735, bottom("user_artworks"))]),
    ("gallery.(witness,user,drawing)", "play_records", [(right("gallery_drawing_exhibits"), ry("gallery_drawing_exhibits", "drawing_id")), (930, ry("gallery_drawing_exhibits", "drawing_id")), (930, bottom("play_records"))]),
    ("myroom_legacy_layouts", "user_myrooms", [(600, top("myroom_legacy_layouts")), (600, bottom("user_myrooms"))]),
    ("placements.user_id", "user_myrooms", [(left("myroom_placements"), ry("myroom_placements", "user_id")), (675, ry("myroom_placements", "user_id")), (675, bottom("user_myrooms"))]),
    ("placements.(user,drawing)", "gallery_drawing_exhibits", [(812, top("myroom_placements")), (812, bottom("gallery_drawing_exhibits"))]),
    ("placements.(user,ai_artwork)", "user_ai_artworks", [(left("myroom_placements"), ry("myroom_placements", "ai_artwork_id")), (496, ry("myroom_placements", "ai_artwork_id")), (496, 312), (522, 312), (522, bottom("user_ai_artworks"))]),
    ("placements.(user,stored_object)", "user_stored_objects", [(right("myroom_placements"), ry("myroom_placements", "stored_object_id")), (928, ry("myroom_placements", "stored_object_id")), (928, 570), (left("user_stored_objects"), 570)]),
    # 콘텐츠 및 도감
    ("drawing_targets", "drawings", [(left("drawing_targets"), ry("drawing_targets", "drawing_id")), (right("drawings"), ry("drawing_targets", "drawing_id"))]),
    ("drawing_drafts.draft_key", "drawing_targets", [(left("drawing_drafts"), ry("drawing_drafts", "draft_key")), (right("drawing_targets"), ry("drawing_drafts", "draft_key"))]),
    ("drawings.chapter_id", "chapters", [(right("drawings"), 285), (1456, 285), (1456, top("chapters"))]),
    ("creature_profiles", "drawings", [(1292, top("creature_profiles")), (1292, bottom("drawings"))]),
    ("creature_facts", "creature_profiles", [(1760, bottom("creature_facts")), (1760, 504), (1396, 504), (1396, bottom("creature_profiles"))]),
    ("creature_tips", "creature_profiles", [(1292, top("creature_tips")), (1292, bottom("creature_profiles"))]),
    ("creature_sources", "creature_profiles", [(1470, top("creature_sources")), (1470, 526), (1378, 526), (1378, bottom("creature_profiles"))]),
]

TABLE_COUNT = sum(1 for n, t in T.items() if not t[5])
VIEW_COUNT = sum(1 for n, t in T.items() if t[5])


def text_w(s, size, k=0.55):
    return len(s) * size * k


def marker_w(m, size=8.6):
    return len(m) * size * 0.68


def svg_table(name):
    group, x, y, w, hub, view, cols = T[name]
    g = GROUPS[group]
    h = height(name)
    stroke = g[8] if hub else "#c9ced6"
    sw = 2.4 if hub else 1
    out = [f'<g id="t-{name}">',
           f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#ffffff" stroke="{stroke}" stroke-width="{sw}"/>',
           f'<rect x="{x}" y="{y}" width="{w}" height="{HEADER_H}" fill="{g[7]}" stroke="{stroke}" stroke-width="{sw}"/>']
    tag_w = 34 if view else 0
    title_size = min(15.5, (w - 18 - tag_w) / (len(name) * 0.56))
    out.append(f'<text x="{x + 9}" y="{y + HEADER_H / 2 + 0.5}" dominant-baseline="central" font-family="{MONO}" '
               f'font-size="{title_size:.1f}" font-weight="700" fill="{g[8]}">{escape(name)}</text>')
    if view:
        out.append(f'<text x="{x + w - 9}" y="{y + HEADER_H / 2 + 0.5}" dominant-baseline="central" text-anchor="end" '
                   f'font-family="{SANS}" font-size="9.5" font-weight="700" fill="#6b7280">VIEW</text>')
    type_size = 10.2
    # 표시(PK·FK·U1) 열은 표시가 있는 행의 타입 중 가장 긴 것 바로 왼쪽에 맞춘다
    marked_types = [text_w(t, type_size, 0.55) for _, m, t in cols if m] or [0]
    mark_right = x + w - 8 - max(marked_types) - 7
    for i, (col, mark, typ) in enumerate(cols):
        cy = y + HEADER_H + PAD + ROW_H * i + ROW_H / 2
        pk = "PK" in mark.split()
        out.append(f'<text x="{x + w - 8}" y="{cy}" dominant-baseline="central" text-anchor="end" font-family="{MONO}" '
                   f'font-size="{type_size}" fill="#6b7280">{escape(typ)}</text>')
        if mark:
            out.append(f'<text x="{mark_right}" y="{cy}" dominant-baseline="central" text-anchor="end" font-family="{SANS}" '
                       f'font-size="8.6" font-weight="700" fill="{g[8]}" letter-spacing="0.3">{escape(mark)}</text>')
            limit = mark_right - marker_w(mark) - 6 - (x + 9)
        else:
            limit = x + w - 8 - text_w(typ, type_size) - 8 - (x + 9)
        size = min(12.6, limit / (len(col) * 0.55))
        out.append(f'<text x="{x + 9}" y="{cy}" dominant-baseline="central" font-family="{MONO}" font-size="{size:.1f}" '
                   f'font-weight="{700 if pk else 400}" fill="#1f2937">{escape(col)}</text>')
    out.append("</g>")
    return "\n".join(out)


def svg_fk(points):
    d = "M " + " L ".join(f"{px:.1f} {py:.1f}" for px, py in points)
    return f'<path d="{d}" fill="none" stroke="#5b6472" stroke-width="1.35" stroke-linejoin="round" marker-end="url(#ref)"/>'


def build():
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
         '<defs><marker id="ref" viewBox="0 0 10 10" refX="9.2" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto">'
         '<path d="M0 0.8 L9.6 5 L0 9.2 Z" fill="#5b6472"/></marker></defs>',
         f'<rect width="{W}" height="{H}" fill="#ffffff"/>',
         f'<text x="34" y="52" font-family="{SANS}" font-size="33" font-weight="800" fill="#16213a">DOROLAND / Full ERD</text>',
         f'<text x="36" y="79" font-family="{SANS}" font-size="16" fill="#4b5563">PostgreSQL 18.6 · 035 | 테이블 {TABLE_COUNT} · VIEW {VIEW_COUNT} · 물리 FK {len(FKS)}</text>',
         f'<text x="1962" y="48" text-anchor="end" font-family="{SANS}" font-size="17" fill="#4b5563">DataGrip 네이티브 원본 기반 · 가로 레이아웃 편집본</text>',
         f'<text x="1962" y="77" text-anchor="end" font-family="{SANS}" font-size="15" fill="#4b5563">PK 기본키 · FK 외래키 · 화살표는 참조 대상 · U1/U2 동일 번호는 한 UNIQUE 제약</text>']
    for label, x, y, w, h, fill, stroke, _, color in GROUPS.values():
        s.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="{fill}" stroke="{stroke}" stroke-width="1.2"/>')
        s.append(f'<text x="{x + 17}" y="{y + 31}" font-family="{SANS}" font-size="19" font-weight="700" fill="{color}">{escape(label)}</text>')
    for name in T:
        s.append(svg_table(name))
    for _, _, pts in FKS:
        s.append(svg_fk(pts))
    s.append(f'<text x="36" y="1104" font-family="{SANS}" font-size="14" fill="#4b5563">전체 컬럼과 타입 · FK 연결선의 정확한 제약 정의는 편집본 및 검증표에 수록</text>')
    s.append(f'<text x="1962" y="1104" text-anchor="end" font-family="{SANS}" font-size="14" font-weight="700" fill="#4b5563">16:9</text>')
    s.append("</svg>")
    return "\n".join(s)


if __name__ == "__main__":
    OUT.write_text(build(), encoding="utf-8")
    print(f"{OUT}  tables={TABLE_COUNT} views={VIEW_COUNT} fks={len(FKS)}")
