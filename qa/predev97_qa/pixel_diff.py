# -*- coding: utf-8 -*-
"""Pre.QA-19: попарный пиксельный автодифф эталона и стенда (Pillow).
Сравниваются одинаковые клипы (область вкладки без шапки; модалка). Результат —
diff_report.json: процент отличающихся пикселей по паре + известные допустимые отличия."""
import json
from pathlib import Path

from PIL import Image, ImageChops

OUT = Path(r"C:\Dev\GitHub\konstshakurov\RE_web_presale\qa\predev97_qa")

STATES = [
    # (состояние, клип: content | modal)
    ("normal", "content"),
    ("modal", "modal"),
    ("zero", "modal"),
    ("nodata", "content"),
    ("logerr", "content"),
]
THEMES = ["dark", "light"]
WIDTHS = [1280, 1024]

# Допустимые отличия по областям (эталон — заглушка бренда/шрифты системные):
KNOWN = {
    "normal": "страница целиком: эталон содержит пояснение и «нет данных»-фрейм прототипа; стенд — живые данные",
    "logerr": "прототип показывает «Ошибка» в daily; стенд-файл содержит monthly=error, daily=ok — статус-чипы в разных строках",
}


def diff(a_path: Path, b_path: Path) -> dict:
    a, b = Image.open(a_path).convert("RGB"), Image.open(b_path).convert("RGB")
    size_delta = (b.size[0] - a.size[0], b.size[1] - a.size[1])
    if a.size != b.size:
        # клипы чуть различаются высотой — сравниваем пересечение, разницу фиксируем
        w, h = min(a.size[0], b.size[0]), min(a.size[1], b.size[1])
        a, b = a.crop((0, 0, w, h)), b.crop((0, 0, w, h))
    # подгонка сдвига ±2px по X и Y (округление clip), выбранное смещение — в отчёт
    best = None
    for dy in (0, -1, 1, -2, 2):
        for dx in (0, -1, 1, -2, 2):
            shifted = b
            if dy or dx:
                shifted = Image.new("RGB", b.size, (0, 0, 0))
                shifted.paste(b, (dx, dy))
            d = ImageChops.difference(a, shifted)
            hist = d.convert("L").histogram()
            changed = sum(hist[8:])
            if best is None or changed < best[1]:
                best = (dx, dy, changed, d)
    dx, dy, changed, d = best
    bbox = d.getbbox()
    total = a.size[0] * a.size[1]
    return {"changed_pct": round(100 * changed / total, 3), "bbox": bbox,
            "size_delta": size_delta, "aligned": [dx, dy]}


report = []
for theme in THEMES:
    for w in WIDTHS:
        for state, clip in STATES:
            a = OUT / f"etalon_{state}_{theme}_{w}.png"
            b = OUT / f"stand_{state}_{theme}_{w}.png"
            if not a.exists() or not b.exists():
                report.append({"state": state, "theme": theme, "width": w, "missing": True})
                continue
            r = diff(a, b)
            r.update({"state": state, "theme": theme, "width": w,
                      "etalon": a.name, "stand": b.name, "known_note": KNOWN.get(state, "")})
            report.append(r)
            print(f"{state:>7} {theme:>5} {w}: changed {r['changed_pct']}%"
                  + f" align={r.get('aligned')}" + (f" bbox={r['bbox']}" if "bbox" in r else ""))

(OUT / "diff_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print("diff_report.json written")
