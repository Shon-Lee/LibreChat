# Audit nhánh `Shon-Lee/ceo-os-v1-build` (CEO OS / Sổ Điều Hành)

- Ngày: 2026-12-17
- Phạm vi: diff giữa `a378657583567310c841d652b0f6b00c83e2bd6b` (merge-base với LibreChat upstream) và `94d57bb09` (19 commit, 392 file, khoảng 66k dòng)
- Cách làm: đọc code tĩnh. Không chạy test, không dựng app, không thử tấn công server thật.

## Tóm tắt

Phần bảo mật làm kỹ. Không thấy lỗi IDOR, không thấy SSRF, và luồng token public được thiết kế tốt. Còn 3 lỗi mức Medium, đều do **giá trị mặc định chưa an toàn**: hiện chưa khai thác được với config production, nhưng rất dễ dính khi deploy kiểu khác.

## Điểm tốt

- **Phân quyền:** mọi truy vấn `/api/ceo` và `/api/strategy` đều lọc theo `user` + `companyId` (hoặc `ownerId` + `tenantId`). Không thấy IDOR.
- **Link check-in public** (`packages/api/src/strategy/public.ts`):
  - Token là `randomBytes(32)`, DB chỉ lưu bản băm sha256.
  - Có TTL, có thu hồi, rate-limit theo cả IP lẫn token.
  - Header `no-store` và `no-referrer`; nginx tắt log cho đường dẫn này.
- **Upload** (`packages/api/src/ceo/files.ts`):
  - Whitelist đuôi file, có giới hạn dung lượng.
  - Không dùng tên file của client làm đường dẫn lưu.
  - Chặn zip bomb cho xlsx; PDF tắt `isEvalSupported`; dùng `xlsx` 0.20.3 (bản đã vá).
- **Lấy website** (`packages/api/src/strategy/website.ts`): chặn IP private sau khi phân giải DNS, giới hạn số redirect.
- **Deploy:**
  - Mongo bật `--auth` và không publish cổng; API chỉ bind `127.0.0.1`.
  - `NODE_ENV=production`, `ALLOW_REGISTRATION=false`.
  - Tắt agents, MCP và actions trong `config/ceo-os/librechat.yaml`.

## Lỗi cần sửa

### 1. [Medium] Mật khẩu demo cứng trong code
- **Vị trí:** `packages/api/src/ceo/seed.ts:13` và `:70`
- **Vấn đề:** `CEO_DEMO_PASSWORD = 'CeoOs!2026'` được dùng làm mặc định khi `CEO_OS_DEMO_PASSWORD` trống. Repo đang public, nên nếu chạy seed trên server mà quên đặt biến này thì ai cũng đăng nhập được bằng `demo@ceo-os.local`.
- **Sửa:** khi `NODE_ENV === 'production'` mà thiếu `CEO_OS_DEMO_PASSWORD` thì ném lỗi, không dùng giá trị mặc định.

### 2. [Medium] `POST /api/ceo/demo-session` cấp phiên đăng nhập không cần mật khẩu, bật sẵn theo mặc định
- **Vị trí:** `api/server/routes/ceo.js` (route `/demo-session`)
- **Vấn đề:** endpoint chỉ tắt khi `NODE_ENV === 'production'` hoặc `CEO_OS_AUTO_LOGIN === 'false'`. Nếu chạy bằng `npm start`, trên staging, hoặc quên đặt `NODE_ENV`, thì bất kỳ ai cũng lấy được JWT của tài khoản demo.
- **Sửa:** đổi sang opt-in, chỉ bật khi `CEO_OS_AUTO_LOGIN === 'true'` **và** `NODE_ENV !== 'production'`.

### 3. [Medium, hiện chưa bật] MCP tool `ceo_company_toon` nhận `userId` từ tham số model truyền vào
- **Vị trí:** `packages/api/src/ceo/mcp/index.ts:229-239`
- **Vấn đề:** `const uid = userId ?? options.defaultUserId`, tức là model tự chọn được userId. Nếu làm theo `config/ceo-os/mcp-config.example.yaml` (dán vào `librechat.yaml` của bản nhiều người dùng), prompt injection có thể khiến model đọc hồ sơ công ty, kế hoạch và số liệu file của user khác.
- **Sửa:** bỏ tham số `userId`; chỉ lấy danh tính từ ngữ cảnh phiên đăng nhập (với LibreChat là `{{LIBRECHAT_USER_ID}}` hoặc header do server gắn), không lấy từ input của tool.

### 4. [Low] Lộ thông tin hạ tầng trong repo public
- **Vị trí:** `deploy/ceo-os/nginx-ceo.conf`
- **Vấn đề:** file chứa IP VPS và domain (`server_name`), kèm `RUNBOOK.md` mô tả đầy đủ cách deploy.
- **Sửa:** chuyển repo sang private, hoặc đưa giá trị thật ra biến môi trường hay file không commit.

## Bảo trì và sản phẩm

- **Fork lệch xa upstream:** khoảng 66k dòng, có sửa vào lõi (`api/server/index.js`, `ToolService.js`, `packages/data-schemas/src/models/index.ts`). Upstream có hàng chục commit mỗi ngày nên rebase sẽ rất tốn công. Nên gom phần sửa lõi thành vài điểm móc mỏng, phần còn lại để trong `packages/api/src/ceo` và `packages/api/src/strategy`.
- **Nội dung tư vấn cần người thật kiểm:** nhiều "luật" từ sách được nhét cứng vào prompt hoặc skills (ví dụ "phí giam nợ 18%/năm", "5 mẫu = 93,75% CI"), cùng con số quảng cáo như `tokenSavingsPct: 82`. Đây là sản phẩm tư vấn tài chính cho CEO nên cần chuyên môn duyệt lại. Hướng "số tính bằng code, đầu ra LLM kiểm bằng zod" là đúng, nên giữ.
- **Test:** phần CEO còn mỏng (`methods/ceo.spec.ts` có 8 test, `ceo/handlers.spec.ts` có 13 test). Nên thêm test chứng minh user A không đọc hay sửa được company, doc, file của user B, và test cho `/demo-session` khi `NODE_ENV=production`.
