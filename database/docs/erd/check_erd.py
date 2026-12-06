# 연결선 검사: 끝점이 부모 표 테두리 위에 있는지, 시작점이 자식 표 테두리 위에 있는지, 선이 다른 표를 지나가지 않는지, 선끼리 몇 번 엇갈리는지.
import build_full_erd as e
def on_border(n, p):
    x, y, w, h = e.box(n); px, py = p; eps = 0.6
    inx = x - eps <= px <= x + w + eps; iny = y - eps <= py <= y + h + eps
    return (inx and (abs(py - y) < eps or abs(py - (y + h)) < eps)) or (iny and (abs(px - x) < eps or abs(px - (x + w)) < eps))
def child_of(label):
    base = label.split(".")[0]
    alias = {"gallery": "gallery_drawing_exhibits", "placements": "myroom_placements"}
    return alias.get(base, base)
segs = []
bad = 0
for label, parent, pts in e.FKS:
    c = child_of(label)
    if not on_border(c, pts[0]): print("start not on child border:", label, pts[0]); bad += 1
    if not on_border(parent, pts[-1]): print("end not on parent border:", label, pts[-1]); bad += 1
    for a, b in zip(pts, pts[1:]):
        if a[0] != b[0] and a[1] != b[1]: print("diagonal:", label, a, b); bad += 1
        segs.append((label, a, b))
        for n in e.T:
            x, y, w, h = e.box(n)
            # 표 안쪽(테두리 1px 안)을 지나가면 문제
            if a[0] == b[0]:
                X = a[0]; y0, y1 = sorted((a[1], b[1]))
                if x + 1 < X < x + w - 1 and max(y0, y + 1) < min(y1, y + h - 1): print("through", n, label); bad += 1
            else:
                Y = a[1]; x0, x1 = sorted((a[0], b[0]))
                if y + 1 < Y < y + h - 1 and max(x0, x + 1) < min(x1, x + w - 1): print("through", n, label); bad += 1
cross = []
for i in range(len(segs)):
    for j in range(i + 1, len(segs)):
        (la, a1, a2), (lb, b1, b2) = segs[i], segs[j]
        if la == lb: continue
        av = a1[0] == a2[0]; bv = b1[0] == b2[0]
        if av == bv: continue
        v, hz = (segs[i], segs[j]) if av else (segs[j], segs[i])
        X = v[1][0]; vy0, vy1 = sorted((v[1][1], v[2][1])); Y = hz[1][1]; hx0, hx1 = sorted((hz[1][0], hz[2][0]))
        if hx0 < X < hx1 and vy0 < Y < vy1: cross.append((v[0], hz[0], X, Y))
print("problems:", bad, "crossings:", cross)
