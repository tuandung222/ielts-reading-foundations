"""Ghi tần suất (thang Zipf của thư viện wordfreq) cho các từ đơn trong danh sách.

Chạy lại khi thêm từ mới: uv run --with wordfreq python scripts/tan_suat.py
"""

import json
from pathlib import Path

from wordfreq import zipf_frequency

DATA = Path(__file__).resolve().parents[1] / "data/tu-vung"
words = [
    line.split(" | ")[0].strip()
    for path in sorted(DATA.glob("*.txt"))
    for line in path.read_text(encoding="utf-8").splitlines()[2:]
    if line.strip()
]
freq = {w: round(zipf_frequency(w, "en"), 2) for w in words if " " not in w}
(DATA / "tan-suat.json").write_text(
    json.dumps(freq, ensure_ascii=False, indent=0, sort_keys=True) + "\n", encoding="utf-8"
)
print(len(words), len(freq))
