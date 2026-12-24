"""Sinh dữ liệu cho trang luyện tập và 26 trang từ vựng từ thư mục data/.

Chạy: uv run python scripts/build.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
DOCS = ROOT / "docs"
POS = {
    "n": "danh từ",
    "v": "động từ",
    "adj": "tính từ",
    "adv": "trạng từ",
    "conj": "liên từ",
    "prep": "giới từ",
    "phr": "cụm từ",
}
# Nhóm nền và nhóm phổ quát học trước, nhóm chủ đề học sau.
ORDER = [
    1,
    2,
    4,
    3,
    5,
    25,
    6,
    8,
    7,
    26,
    24,
    11,
    18,
    9,
    17,
    14,
    15,
    20,
    21,
    16,
    19,
    10,
    13,
    12,
    23,
    22,
]


def pos_vi(pos: str) -> str:
    return ", ".join(POS[p.strip()] for p in pos.split(","))


def read_group(path: Path, freq: dict[str, float]) -> dict:
    lines = path.read_text(encoding="utf-8").splitlines()
    title = lines[0].removeprefix("# ")
    intro = lines[1].removeprefix("> ")
    words = []
    for line in lines[2:]:
        if not line.strip():
            continue
        w, pos, vi, ex, syn = (x.strip() for x in line.split(" | "))
        words.append(
            {
                "w": w,
                "pos": pos_vi(pos),
                "bac": level(w, freq),
                "vi": vi,
                "ex": ex,
                "syn": syn,
                "dang": sorted({m.lower() for m in re.findall(r"\*([^*]+)\*", ex)} - {w}),
            }
        )
    return {"id": path.stem[:2], "slug": path.stem, "ten": title, "gioi_thieu": intro, "tu": words}


def level(word: str, freq: dict[str, float]) -> int:
    """Bậc 1 là từ hay gặp nhất. Cụm từ không có tần suất riêng nên xếp bậc 2."""
    z = freq.get(word)
    if z is None:
        return 2
    return 1 if z >= 4.7 else 2 if z >= 4.0 else 3


def read_groups() -> list[dict]:
    freq = json.loads((DATA / "tu-vung/tan-suat.json").read_text(encoding="utf-8"))
    return [read_group(p, freq) for p in sorted((DATA / "tu-vung").glob("*.txt"))]


def group_page(g: dict, note: str) -> str:
    bold = lambda s: re.sub(r"\*([^*]+)\*", r"**\1**", s)  # noqa: E731
    tips, passage, trans, checks = (x.strip() for x in note.split("\n---\n"))
    out = [
        "---\nhide:\n  - toc\n---\n",
        f"# {g['ten']}",
        "",
        g["gioi_thieu"],
        "",
        f'<div data-tu="{g["id"]}"></div>',
        "",
        "## Bảng từ",
        "",
        "<div data-che></div>",
        "",
        '<div class="tu-bang" markdown>',
        "",
        "| Từ | Nghĩa | Ví dụ | Cách nói khác | Bậc |",
        "|---|---|---|---|---|",
    ]
    for w in g["tu"]:
        cells = [f"**{w['w']}** *({w['pos']})*", w["vi"], bold(w["ex"]), w["syn"], str(w["bac"])]
        out.append("| " + " | ".join(cells) + " |")
    out += ["", "</div>", "", "## Chỗ dễ nhầm", "", tips, "", "## Đọc trong ngữ cảnh", ""]
    out += [
        "Đọc đoạn văn trước, đoán nghĩa các từ in đậm, rồi trả lời hai câu bên dưới. "
        "Đoạn văn do repo soạn để luyện từ, không dùng làm nguồn trích dẫn.",
        "",
        "> " + passage,
        "",
    ]
    for i, line in enumerate(checks.splitlines(), 1):
        q, a, why = (x.strip() for x in line.split(" | "))
        out += [f"{i}. {q} *(True, False hay Not Given?)*", ""]
        out += [f'    ??? success "Đáp án câu {i}"', "", f"        **{a}.** {why}", ""]
    out += ['??? note "Bản dịch đoạn văn"', "", "    " + trans, ""]
    return "\n".join(out)


def read_exercises() -> dict[str, dict]:
    out = {}
    for path in sorted([*(DATA / "dang").glob("*.yaml"), *(DATA / "bai-doc").glob("*.yaml")]):
        d = yaml.safe_load(path.read_text(encoding="utf-8"))
        d["paras"] = [" ".join(p.split()) for p in d["paras"]]
        out[path.stem] = d
    return out


def outputs() -> dict[Path, str]:
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":")) + "\n"  # noqa: E731
    groups = read_groups()
    files = {
        DOCS / "assets/tu-vung.json": dump({"thu_tu": [f"{i:02d}" for i in ORDER], "nhom": groups})
    }
    for g in groups:
        note = (DATA / f"tu-vung/ghi-chu/{g['id']}.md").read_text(encoding="utf-8")
        files[DOCS / f"tu-vung/{g['slug']}.md"] = group_page(g, note)
    for name, d in read_exercises().items():
        files[DOCS / f"assets/bai/{name}.json"] = dump(d)
    for path in sorted((DATA / "quiz").glob("*.yaml")):
        files[DOCS / f"assets/quiz/{path.stem}.json"] = dump(
            yaml.safe_load(path.read_text(encoding="utf-8"))
        )
    return files


def main() -> None:
    for path, text in outputs().items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    print(f"Đã ghi {len(outputs())} tệp.")


if __name__ == "__main__":
    main()
