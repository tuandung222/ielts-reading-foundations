"""Danh sách từ: đủ trường, không trùng, ví dụ có đánh dấu, ghi chú đúng khuôn."""

import re
from collections import Counter

import pytest

from scripts.build import DATA, ORDER, POS, read_groups

GROUPS = read_groups()
WORDS = [(g["id"], w) for g in GROUPS for w in g["tu"]]


def test_so_luong():
    assert len(GROUPS) == 26
    assert sorted(ORDER) == list(range(1, 27))
    assert {len(g["tu"]) for g in GROUPS} == {30}


def test_khong_trung():
    assert [w for w, n in Counter(w["w"].lower() for _, w in WORDS).items() if n > 1] == []


@pytest.mark.parametrize("g", GROUPS, ids=lambda g: g["id"])
def test_vi_du_danh_dau_dung_tu(g):
    for w in g["tu"]:
        marked = re.findall(r"\*([^*]+)\*", w["ex"])
        assert marked, w["w"]
        # chữ đầu của từ phải xuất hiện trong phần được đánh dấu, trừ động từ bất quy tắc
        stem = w["w"].lower().split()[0][:2]
        assert any(m.lower().startswith(stem) for m in marked) or w["w"] in IRREGULAR, (
            w["w"],
            marked,
        )
        assert w["vi"] and w["syn"], w["w"]


IRREGULAR = {
    "be prone to",
    "be subject to",
    "give rise to",
    "run out of",
    "sink",
    "take part in",
    "wear out",
}


@pytest.mark.parametrize("g", GROUPS, ids=lambda g: g["id"])
def test_ghi_chu(g):
    text = (DATA / f"tu-vung/ghi-chu/{g['id']}.md").read_text(encoding="utf-8")
    parts = text.split("\n---\n")
    assert len(parts) == 4
    bold = re.findall(r"\*\*([^*]+)\*\*", parts[1])
    assert len(bold) >= 8, "đoạn văn dùng quá ít từ trong nhóm"
    for line in parts[3].strip().splitlines():
        _, answer, why = line.split(" | ")
        assert answer.strip() in {"TRUE", "FALSE", "NOT GIVEN"}
        assert why.strip()


def test_loai_tu_hop_le():
    assert all(w["pos"] for _, w in WORDS)
    assert set(POS)
