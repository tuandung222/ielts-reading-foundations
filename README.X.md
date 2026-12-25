# IELTS Reading Foundations

Giáo trình tiếng Việt về IELTS Academic Reading, dành cho người đang ở khoảng band 4.5 đến 5.5 và nhắm tới 6.5, với điểm yếu chính là từ vựng.

## Nội dung

- **1.200 từ và cụm từ** chia 40 nhóm. Mỗi nhóm có nghĩa, câu ví dụ, cách nói khác, chỗ dễ nhầm và một đoạn văn dùng chính các từ đó. Thẻ ôn tự xếp lịch theo ngày.
- **6 bài về cách xử lý từ**: nhận ra ý được viết lại, đoán nghĩa, cấu tạo từ, từ quen mà nghĩa lạ, cặp từ dễ nhầm, cụm từ đi liền nhau.
- **11 bài kỹ năng đọc**: từ đọc lướt, đọc quét, câu chủ đề tới cách tách một câu dài.
- **11 dạng câu hỏi**, mỗi dạng một bài giảng có ví dụ giải từng bước và ba bài tập khó dần.
- **6 bài chiến thuật**: chia giờ, bẫy, thi trên máy, chép đáp án, xử lý bài khó, chữa đề.
- **12 bài đọc tăng dần** từ 4.5 tới 6.5 và **4 đề đủ 40 câu** làm trong 60 phút.
- **Lộ trình** 3 ngày, 7 ngày, 14 ngày và 4 tuần.

Mọi câu hỏi đều có câu trích làm bằng chứng và lời giải thích, phần lớn có thêm bảng đối chiếu cách nói trong đề với cách nói trong bài. Mọi bài đọc đều có bản dịch từng đoạn. Tiến độ lưu trong trình duyệt, không gửi đi đâu.

Bắt đầu từ [docs/index.md](docs/index.md).

## Chạy trên máy

```bash
uv sync
uv run mkdocs serve
```

## Sửa nội dung

Từ vựng, bài đọc và câu hỏi nằm trong `data/`. Sau khi sửa, sinh lại các trang và dữ liệu:

```bash
uv run python scripts/build.py
```

Các tệp `docs/tu-vung/NN-*.md` và `docs/assets/*.json` được sinh tự động, không sửa tay.

## Kiểm tra

```bash
uv run pytest
uv run mkdocs build --strict
```

Test kiểm tra: mỗi đáp án điền từ có nguyên văn trong bài và không quá số từ, mỗi câu trích làm bằng chứng khớp với bài, mỗi đề đủ 40 câu và đúng độ dài, từ vựng không trùng, tệp sinh ra khớp với `data/`.

## Giới hạn

Bài đọc và câu hỏi do repo soạn theo khuôn dạng của đề, không phải đề chính thức và chưa được hiệu chuẩn trên thí sinh. IELTS không công bố danh sách từ theo band. Mức band trong repo là ước lượng. Chi tiết ở [docs/nguon.md](docs/nguon.md).

## Giấy phép

Nội dung theo CC BY 4.0. IELTS là nhãn hiệu của các đơn vị đồng sở hữu, repo này không liên kết với họ.
