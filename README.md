# Salem 1692 – chơi nhiều người trên Replit

Gồm 3 file: `server.js` (máy chủ), `index.html` (trang game), `package.json`. Không cần cài thư viện nào.

## Đưa lên Replit
1. Vào replit.com → **Create Repl** → chọn mẫu **Node.js** → đặt tên (ví dụ `salem1692`).
2. Xóa file mẫu (`index.js`), rồi **tải lên (Upload file)** đúng 3 file: `server.js`, `index.html`, `package.json`
   (nếu Replit hỏi ghi đè `package.json` thì chọn đồng ý). Cả 3 file nằm ở thư mục gốc, không để trong thư mục con.
3. Bấm **Run**. Replit sẽ mở cửa sổ web; sao chép địa chỉ của cửa sổ đó (dạng `https://....replit.dev` hoặc `.replit.app`) gửi cho bạn bè.
4. Bạn bấm **Chơi nhiều người → Tạo phòng**, gửi **mã phòng** cho mọi người. Họ mở cùng địa chỉ, nhập mã rồi bấm **Vào phòng**. Chủ phòng bấm **▶ Bắt đầu ván**.

## Chạy liên tục (không phải giữ tab Replit mở)
Dùng **Deploy** của Replit. Máy chủ lưu phòng trong bộ nhớ nên phải chạy **một** bản duy nhất:
- Chọn **Reserved VM** (khuyên dùng), hoặc **Autoscale** và đặt số máy tối đa = 1.
- Lệnh chạy: `npm start`.
Nếu không deploy, trang chỉ hoạt động khi Repl đang chạy.

## Lưu ý
- Chủ phòng là người giữ ván đấu trong trình duyệt của họ: chủ phòng tải lại trang hoặc thoát thì ván dừng. Người chơi khác tải lại trang thì tự vào lại đúng chỗ.
- Mọi người ngồi quanh bàn, 30 giây mỗi lượt, chỗ trống do bot chơi.
- Dữ liệu ván được gửi tới mọi máy trong phòng nên phù hợp chơi với bạn bè.
- Kiểm tra máy chủ: mở `/healthz`, thấy chữ `ok` là đang chạy.
