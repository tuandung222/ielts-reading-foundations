"""Bài đọc, bài tập theo dạng và các đề: đáp án phải kiểm chứng được trong bài."""

import re
from collections import Counter

import pytest

from scripts.build import DOCS, read_exercises

EX = read_exercises()
ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"]
TESTS = {f"de-{n}": [f"de-{n}{c}" for c in "abc"] for n in (1, 2, 3, 4)}
LIMITS = {
    "ONE WORD ONLY": (1, False),
    "ONE WORD AND/OR A NUMBER": (1, True),
    "NO MORE THAN TWO WORDS": (2, False),
    "NO MORE THAN TWO WORDS AND/OR A NUMBER": (2, True),
    "NO MORE THAN THREE WORDS": (3, False),
    "NO MORE THAN THREE WORDS AND/OR A NUMBER": (3, True),
}
TEXT = {"sentence", "summary", "short", "diagram"}

ITEMS = [
    pytest.param(name, d, g, it, id=f"{name}-{gi}-{ii}")
    for name, d in EX.items()
    for gi, g in enumerate(d["groups"])
    for ii, it in enumerate(g["items"])
]


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9% ]+", " ", s.lower().replace(",", "")).strip()


@pytest.mark.parametrize("name,d,g,it", ITEMS)
def test_bang_chung_nam_trong_bai(name, d, g, it):
    evs = it["ev"] if isinstance(it["ev"], list) else [it["ev"]]
    for ev in evs:
        assert ev and any(ev in p for p in d["paras"]), ev
    assert it["why"]


@pytest.mark.parametrize("name,d,g,it", ITEMS)
def test_dap_an_hop_le(name, d, g, it):
    t, a = g["type"], it["a"]
    if t in {"tfng", "ynng"}:
        assert a in ({"TRUE", "FALSE", "NOT GIVEN"} if t == "tfng" else {"YES", "NO", "NOT GIVEN"})
    elif t == "mc":
        assert len(it["o"]) == 4 and a in "ABCD"
    elif t == "mc2":
        assert len(a) == 2 and len(it["o"]) == 5
    elif t == "info":
        assert a in "ABCDEFGH"[: len(d["paras"])]
        assert it["ev"] in d["paras"]["ABCDEFGH".index(a)]
    elif t == "heading":
        assert ROMAN.index(a) < len(g["options"])
    elif t in {"feature", "ending", "bank"}:
        assert "ABCDEFGHIJ".index(a) < len(g["options"])
    elif t in TEXT:
        words, number = LIMITS[g["limit"]]
        passage = f" {norm(' '.join(d['paras']))} "
        assert any(f" {norm(x)} " in passage for x in a), a
        for x in a:
            plain = [w for w in x.split() if not re.fullmatch(r"[\d.,%]+", w)]
            assert len(plain) <= words, x
            assert number or len(plain) == len(x.split()), x
    else:
        raise AssertionError(t)


@pytest.mark.parametrize("name,d,g,it", ITEMS)
def test_bang_doi_chieu_lay_tu_bai(name, d, g, it):
    """Cột bên phải của bảng đối chiếu phải là chữ có trong bài."""
    text = norm(" ".join(d["paras"]))
    for pair in it.get("pp") or []:
        assert len(pair) == 2
        for piece in re.split(r"\s*(?:\.\.\.|,|;)\s*", pair[1]):
            assert norm(piece) in text, pair


@pytest.mark.parametrize("name", EX)
def test_nhom_cau_hoi(name):
    for g in EX[name]["groups"]:
        n = len(g["items"])
        if g["type"] in {"summary", "bank", "diagram"} and g.get("text"):
            flat = str(g["text"])
            assert flat.count("{}") == n, g.get("title")
        if g["type"] == "heading":
            assert len(g["options"]) > n
            assert len({i["a"] for i in g["items"]}) == n
        if g["type"] == "ending":
            assert len(g["options"]) > n
            assert len({i["a"] for i in g["items"]}) == n


@pytest.mark.parametrize("name", EX)
def test_ban_dich_du_doan(name):
    d = EX[name]
    assert len(d["vi"]) == len(d["paras"])
    for w in d.get("gloss") or {}:
        assert w.lower() in " ".join(d["paras"]).lower(), w


@pytest.mark.parametrize("name", EX)
def test_so_do_co_hinh(name):
    for g in EX[name]["groups"]:
        if g["type"] == "diagram":
            assert (DOCS / f"assets/hinh/{g['svg']}.svg").exists(), g["svg"]
        if g["type"] == "summary":
            assert g.get("form") in {"notes", "table", "flow", "summary"}, name


@pytest.mark.parametrize("test", TESTS)
def test_de_du_40_cau_va_do_dai(test):
    parts = [EX[p] for p in TESTS[test]]
    count = lambda g: sum(2 if g["type"] == "mc2" else 1 for _ in g["items"])  # noqa: E731
    assert [sum(count(g) for g in p["groups"]) for p in parts] == [13, 13, 14]
    assert 2150 <= sum(len(" ".join(p["paras"]).split()) for p in parts) <= 2750


@pytest.mark.parametrize("kind", ["tfng", "ynng", "mc"])
def test_dap_an_khong_lech(kind):
    """Không đáp án nào chiếm quá nửa, để không đoán theo thói quen được."""
    c = Counter(
        i["a"] for d in EX.values() for g in d["groups"] if g["type"] == kind for i in g["items"]
    )
    assert max(c.values()) <= sum(c.values()) / 2, c
    assert len(c) == (4 if kind == "mc" else 3), c


def test_yaml_khong_vo_vi_dau_phay():
    """Dấu phẩy không có ngoặc kép trong YAML làm một giá trị vỡ thành hai mà không báo lỗi."""
    for name, d in EX.items():
        for k, v in (d.get("gloss") or {}).items():
            assert isinstance(k, str) and isinstance(v, str) and v, (name, k)
        for g in d["groups"]:
            for it in g["items"]:
                assert set(it) <= {"q", "o", "a", "ev", "why", "pp"}, (name, it)
                assert isinstance(it["why"], str) and all(
                    isinstance(o, str) for o in it.get("o") or []
                )
            for o in g.get("options") or []:
                assert isinstance(o, str), (name, o)
