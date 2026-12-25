"""Tệp sinh ra, câu hỏi nhanh, liên kết widget và lời văn."""

import re
from pathlib import Path

import pytest
import yaml

from scripts.build import DATA, DOCS, ROOT, outputs, read_exercises

PAGES = sorted([*DOCS.rglob("*.md"), ROOT / "README.X.md"])


def test_tep_sinh_ra_khop_du_lieu():
    cu = [str(p) for p, t in outputs().items() if not p.exists() or p.read_text("utf-8") != t]
    assert cu == [], "chạy lại: uv run python scripts/build.py"


@pytest.mark.parametrize("path", sorted((DATA / "quiz").glob("*.yaml")), ids=lambda p: p.stem)
def test_cau_hoi_nhanh(path: Path):
    for q in yaml.safe_load(path.read_text(encoding="utf-8"))["cau"]:
        assert len(q["o"]) == 4 and len(set(q["o"])) == 4, q["q"]
        assert q["why"] and q["q"].count("*") % 2 == 0


def test_widget_tro_dung_du_lieu():
    names = set(read_exercises())
    quizzes = {p.stem for p in (DATA / "quiz").glob("*.yaml")}
    used = set()
    for page in PAGES:
        text = page.read_text(encoding="utf-8")
        for x in re.findall(r'data-bai="([^"]+)"', text):
            assert x in names
            used.add(x)
        for x in re.findall(r'data-de="([^"]+)"', text):
            assert {x + c for c in "abc"} <= names
            used |= {x + c for c in "abc"}
        for x in re.findall(r'data-quiz="([^"]+)"', text):
            assert x in quizzes
            used.add(x)
    assert used == names | quizzes


def test_trang_nao_cung_co_trong_muc_luc():
    nav = (ROOT / "mkdocs.yml").read_text(encoding="utf-8")
    thieu = [
        str(p.relative_to(DOCS))
        for p in DOCS.rglob("*.md")
        if f"{p.relative_to(DOCS)}\n" not in nav
    ]
    assert thieu == []


@pytest.mark.parametrize("page", PAGES, ids=lambda p: str(p.relative_to(ROOT)))
def test_loi_van(page: Path):
    text = page.read_text(encoding="utf-8")
    assert not re.search(r"\b[Tt]ôi\b", text)
    assert "\u2014" not in text and "\u2013" not in text
    assert "bịa" not in text.lower()


def test_bai_giang_khong_lo_de():
    """Bài giảng không trích nguyên văn bài luyện tập, để người học không biết trước đáp án."""

    def cum_7_chu(text: str) -> set[tuple[str, ...]]:
        w = re.findall(r"[a-z']+", text.lower())
        return {tuple(w[i : i + 7]) for i in range(len(w) - 6)}

    lesson = set().union(*(cum_7_chu(p.read_text(encoding="utf-8")) for p in PAGES))
    for name, d in read_exercises().items():
        assert not cum_7_chu(" ".join(d["paras"])) & lesson, name
