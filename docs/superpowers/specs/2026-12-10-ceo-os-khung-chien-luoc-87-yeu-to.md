# CEO OS: khung chiến lược 87 yếu tố (đã chốt 10/12/2026)

Chủ dự án chốt ngày 10/12/2026: "Ok đồng ý đó chưa cần thêm ngành cứ base cái khuôn chung đi".

Bản xem được: https://claude.ai/artifact/XhYvyDnFRir3JxxLr6ZwsS

## Gốc
- APQC PCF 8.0 Cross-Industry, sheet "1.0 Develop Vision and Strategy" (131 dòng, mục 1.1 đến 1.4). File: `E:\PCF 8.0_Final_Released_v3_Metrics tab changes.xlsx`.
- Bổ sung từ cùng file: 11.1.1.1 và 9.8.1.5 và 8.3.1.2 (khẩu vị rủi ro), 4.1.1.6 và 4.1.6 và 5.1.2.4 (ràng buộc cung ứng), 7.2.1.3 (nhân sự), 9.1 (nguồn vốn), 11 (rủi ro).
- Khung EA 7 chặng: `E:\CEO OS\.agents\skills\ea-decision-architecture\SKILL.md`.
- Đích: 11 tài liệu đang có (4 tài liệu điều hành và 7 bảng kế hoạch năm). Không thêm, không bớt.

## 4 điểm đã chốt
1. Giữ đủ 87 yếu tố trong 7 nhóm A đến G. Mã yếu tố (A1 đến G7) là mã chuẩn dùng trong code và dữ liệu.
2. Tư thế rủi ro (nhóm D): AI và động cơ gợi ý trước từ BCTC và số chuẩn ngành, ghi rõ "gợi ý", chủ sửa.
3. Chưa thêm ngành. Mọi công ty dùng khuôn chung. Nhóm B vẫn nghiên cứu theo đúng ngành của công ty, nhưng không viết bộ câu hỏi hay danh sách riêng cho từng ngành. 5 nhóm ngành (archetype) đang có trong động cơ giữ nguyên.
4. Kết quả rải vào 11 tài liệu theo cột "Hiện ở". Nguồn của mọi dòng xem ở tài liệu "Trò chuyện và dữ liệu".

## Luật dữ liệu
- Mỗi yếu tố có đúng một trạng thái: `sourced` (có nguồn: link, trang), `inferred` (suy ra, ghi căn cứ là mã các yếu tố khác hoặc nguồn), `owner` (chủ nói), `missing` (chưa có).
- Số liệu phải có nguồn hoặc là chủ nói. Không đoán theo kích cỡ. Công ty niêm yết thì số lấy từ BCTC hoặc BCTN, tập đoàn dùng số hợp nhất.
- Chủ đưa khoảng số thì lưu và hiện khoảng, không tự chọn một con số.
- Câu hỏi của chủ được trả lời trước, khung chạy sau. Hỏi chủ mỗi lượt một câu, có "Để sau".

## Luồng
1. Chủ dán website.
2. 4 lượt tìm web song song: vĩ mô chung (A), ngành (B), công ty và BCTC (C), quy định và rủi ro. Vĩ mô làm mới mỗi tuần, dùng chung cho mọi khách. Ngành dùng chung cho khách cùng ngành trong 7 ngày. Công ty lưu 7 ngày theo tên miền.
3. Hồ sơ nghiên cứu: mỗi dòng có nguồn hoặc ghi rõ chưa có.
4. Hỏi chủ phần còn thiếu, chủ yếu nhóm D và E.
5. Động cơ đổ vào 7 bảng; nhóm F và G ra phương án và lịch.
6. Chat tự do có tìm web (làm sau đợt này).
Thời gian chờ chủ đã đồng ý: 1 đến 2,5 phút.

## Tên chỗ hiện
Hôm nay; Thị trường = Thị trường và tăng trưởng; Rò rỉ = Rò rỉ lợi nhuận; Dữ liệu = Trò chuyện và dữ liệu; Bảng 1 Danh mục; Bảng 2 Cầu nối tăng trưởng; Bảng 3 Công suất 3 kịch bản; Bảng 4 Lịch 12 tháng; Bảng 5 Chi phí và nhân sự; Bảng 6 Tiền mặt và lãi lỗ; Bảng 7 Rủi ro và 5 ngưỡng.

## A. Vĩ mô chung (16 yếu tố)
Gốc: PCF 1.1.1.4 đến 1.1.1.9. Chung cho mọi ngành. Nghiên cứu một lần mỗi tuần, dùng chung cho mọi khách.

Mỗi yếu tố phải ghi rõ nó chạm vào công ty qua dòng nào. Ví dụ lãi suất chạm vào chi phí lãi vay ở Bảng 6.

| Mã | PCF | Yếu tố | AI tìm hoặc hỏi gì | Nguồn | Hiện ở |
|---|---|---|---|---|---|
| A1 | 1.1.1.4 | Tăng trưởng kinh tế | GDP quý gần nhất, dự báo năm tới của Chính phủ và tổ chức quốc tế | Web | Thị trường, Bảng 2 |
| A2 | 1.1.1.4 | Lạm phát | Chỉ số giá tiêu dùng, giá nhóm hàng liên quan tới ngành của khách | Web | Bảng 2: giá bán, Bảng 5: chi phí |
| A3 | 1.1.1.4 | Lãi suất và tín dụng | Lãi vay doanh nghiệp phổ biến, tăng trưởng tín dụng, chủ trương của NHNN | Web | Bảng 6: lãi vay, Ngưỡng nợ |
| A4 | 1.1.1.4 | Tỷ giá | USD/VND và đồng tiền của thị trường mua hàng, bán hàng chính; xu hướng 12 tháng | Web | Bảng 5: hàng nhập, Bảng 6 |
| A5 | 1.1.1.4 | Sức mua | Tổng bán lẻ hàng hóa và dịch vụ, niềm tin tiêu dùng | Web | Bảng 2 |
| A6 | 1.1.1.4 | Giá năng lượng | Xăng dầu, điện, gas | Web | Bảng 5 |
| A7 | 1.1.1.4 | Đầu tư công và vốn nước ngoài | Tiến độ giải ngân đầu tư công, vốn FDI vào | Web | Bảng 2 |
| A8 | 1.1.1.4 | Xuất nhập khẩu và thuế quan | Kim ngạch, thị trường lớn, thuế quan của nước mua hàng (ví dụ thuế đối ứng của Mỹ) | Web | Thị trường, Bảng 7 |
| A9 | 1.1.1.5 | Hiệp định thương mại | Ưu đãi thuế từ EVFTA, CPTPP, RCEP cho đúng mặt hàng của khách | Web | Thị trường |
| A10 | 1.1.1.5 | Thuế và chính sách chung | Thuế thu nhập doanh nghiệp, thuế giá trị gia tăng, hóa đơn điện tử, gói giãn giảm thuế đang hiệu lực | Web | Bảng 6 |
| A11 | 1.1.1.4 | Lao động và lương | Lương tối thiểu vùng, ngành đang thiếu người, mức lương thị trường | Web | Bảng 5 |
| A12 | 1.1.1.9 | Dân số | Độ tuổi, thu nhập, đô thị hóa ở vùng khách đang bán | Web | Thị trường |
| A13 | 1.1.1.7 | Xã hội và thói quen | Mua online, tiêu dùng xanh, quan tâm sức khỏe | Web | Thị trường |
| A14 | 1.1.1.8 | Công nghệ chung | Tự động hóa, thanh toán số, thương mại điện tử, AI | Web | Rò rỉ |
| A15 | 1.1.1.6 | Môi trường và khí hậu | Thời tiết cực đoan, cam kết phát thải ròng bằng 0, thuế carbon biên giới của EU | Web | Bảng 7 |
| A16 | 1.1.1.5 | Chính trị và luật chung | Luật mới có hiệu lực trong năm, sắp xếp bộ máy nhà nước | Web | Bảng 7 |

## B. Yếu tố ảnh hưởng ngành (19 yếu tố)
Gốc: PCF 1.1.1.1 đến 1.1.1.3, 1.1.1.10, 1.1.2, 3.1. Khung chung, nội dung riêng theo ngành. Dùng chung cho mọi khách cùng ngành trong 7 ngày.

Đây là phần anh hỏi "yếu tố ảnh hưởng ngành". Mỗi ngành điền khác nhau, xem phần Khuôn riêng ngành bên dưới.

| Mã | PCF | Yếu tố | AI tìm hoặc hỏi gì | Nguồn | Hiện ở |
|---|---|---|---|---|---|
| B1 | 3.1 | Quy mô và tăng trưởng ngành | Sản lượng hoặc doanh thu toàn ngành 3 năm, dự báo năm tới | Web | Thị trường |
| B2 | 1.1.1.4 | Động lực cầu | Cầu của ngành phụ thuộc vào gì và các yếu tố đó đang lên hay xuống. Ví dụ thép theo xây dựng và bất động sản | Web, Suy luận | Bảng 2: vì sao doanh thu đổi |
| B3 | 1.1.1.4 | Chu kỳ ngành | Ngành đang lên, đỉnh, xuống hay đáy; dấu hiệu nào cho biết | Web | Thị trường, Bảng 3: kịch bản |
| B4 | 3.1 | Mùa vụ | Tháng cao điểm, tháng thấp điểm, lấy từ báo cáo quý của công ty niêm yết cùng ngành | Web, BCTC | Bảng 4 |
| B5 | 4.1.1.6 | Giá đầu vào chính | 3 đến 5 nguyên liệu chiếm phần lớn giá vốn, giá hiện tại, xu hướng 12 tháng | Web | Bảng 5, Bảng 6: giá vốn |
| B6 | 3.1 | Giá bán của ngành | Giá bán bình quân đang tăng hay giảm, ai dẫn giá | Web | Bảng 2: phần giá |
| B7 | 3.1 | Cung toàn ngành | Công suất toàn ngành, đang dư hay thiếu, nhà máy mới sắp chạy | Web | Bảng 3, Bảng 7 |
| B8 | 1.1.1.5 | Hàng nhập và phòng vệ thương mại | Hàng nhập cạnh tranh; thuế chống bán phá giá đang áp hoặc đang điều tra, ở trong nước và ở nước khách xuất tới | Web | Bảng 7 |
| B9 | 1.1.1.2 | Năm lực cạnh tranh | Sức ép từ khách mua, nhà cung cấp, đối thủ mới, hàng thay thế, cạnh tranh trong ngành. Mỗi lực chấm mạnh, vừa, yếu kèm lý do | Suy luận | Thị trường |
| B10 | 1.1.1.1 | Đối thủ chính | 3 đến 7 đối thủ: tên, quy mô, thị phần, giá. Đối thủ niêm yết thì lấy số từ BCTC | Web, BCTC | Thị trường |
| B11 | 1.1.1.2 | So với đối thủ | Công ty mạnh hơn, yếu hơn đối thủ ở đâu | Suy luận | Thị trường |
| B12 | 1.1.1.3 | Hàng thay thế | Sản phẩm khác giải cùng nhu cầu. Ví dụ nhôm thay thép | Web | Bảng 7 |
| B13 | 1.1.2 | Khách hàng và nhu cầu | Nhóm khách, vì sao họ mua, nhu cầu đang đổi thế nào | Web, Website, Chủ | Thị trường |
| B14 | 1.1.1.5 | Quy định riêng ngành | Giấy phép, điều kiện kinh doanh, văn bản có số hiệu và ngày hiệu lực | Web | Bảng 7 |
| B15 | 1.1.1.5 | Tiêu chuẩn và chứng nhận | Tiêu chuẩn sản phẩm, an toàn thực phẩm, chứng nhận cần để xuất khẩu | Web | Bảng 5, Bảng 7 |
| B16 | 1.1.1.8 | Công nghệ riêng ngành | Công nghệ mới làm đổi giá thành hoặc chất lượng | Web | Thị trường |
| B17 | 3.1 | Kênh phân phối | Kênh phổ biến, chiết khấu từng kênh, khách đang chuyển kênh nào | Web | Bảng 2, Rò rỉ |
| B18 | 1.1.1.10 | Sở hữu trí tuệ | Nhãn hiệu, bằng sáng chế, tranh chấp trong ngành | Web | Bảng 7 |
| B19 | 1.1.3.3 | Số chuẩn của ngành | Biên lãi gộp, ngày tồn kho, ngày thu tiền, doanh thu mỗi người, nợ trên vốn của nhóm công ty niêm yết cùng ngành | BCTC | Rò rỉ, Gợi ý 5 ngưỡng |

## C. Bên trong công ty (13 yếu tố)
Gốc: PCF 1.1.3, 1.4 · EA chặng 2 và 3. Khung chung. Nghiên cứu riêng cho từng khách mỗi lần dán website.

Quy mô lấy từ báo cáo, không đoán. Lỗi "tập đoàn 19 người" nằm ở dòng Quy mô thật.

| Mã | PCF | Yếu tố | AI tìm hoặc hỏi gì | Nguồn | Hiện ở |
|---|---|---|---|---|---|
| C1 | 1.1.3.1 | Hồ sơ pháp lý | Tên đầy đủ, mã số thuế, năm lập, vốn điều lệ, ngành nghề, trụ sở, nhà máy | Website, Web | Dữ liệu |
| C2 | 1.1.3.1 | Sở hữu và tập đoàn | Công ty mẹ, công ty con, công ty liên kết, cổ đông lớn, có niêm yết không | BCTN, BCTC | Bảng 1 |
| C3 | 1.1.3.1 | Quy mô thật | Số nhân sự, nhà máy, chi nhánh, cửa hàng | BCTN, Website | Mọi bảng |
| C4 | 1.4 | Mô hình kinh doanh | Bán gì, cho ai, qua kênh nào, thu tiền thế nào | Website, BCTN | Hôm nay |
| C5 | 1.2.7 | Mảng kinh doanh | Các mảng và phần doanh thu, lợi nhuận của từng mảng, lấy từ báo cáo bộ phận trong BCTC | BCTC | Bảng 1 |
| C6 | 1.1.3.5 | Sức khỏe tài chính 3 năm | Doanh thu, lãi gộp, lãi ròng, nợ vay, tiền mặt, dòng tiền kinh doanh, tồn kho, phải thu. Không niêm yết thì hỏi chủ | BCTC, Chủ | Bảng 6 |
| C7 | 1.1.3.2 | Vận hành và công suất | Công suất thiết kế, mức đang dùng, chỗ nghẽn | BCTN, Chủ | Bảng 3 |
| C8 | 1.1.3.3 | Mốc so sánh vận hành | Thời gian giao hàng, tỷ lệ lỗi, ngày tồn kho, đặt cạnh số chuẩn của ngành | Chủ, BCTC | Rò rỉ |
| C9 | 1.1.3.4 | Hệ thống và dữ liệu | Đang dùng phần mềm gì, số liệu nằm ở đâu, chỗ nào trùng lặp | Chủ | Dữ liệu |
| C10 | 1.1.3.6 | Năng lực lõi | Mỗi năng lực xếp: tạo khác biệt, phổ thông hay sắp bỏ; và đang tốt, đang chậm hay đang rò tiền | Suy luận, Chủ | Rò rỉ |
| C11 | EA 2 | Chuỗi tạo ra tiền | Từ nhận đơn tới thu tiền: chỗ chậm, chỗ rò | Chủ, BCTC | Rò rỉ |
| C12 | 1.2.6 | Kế hoạch đã công bố | Chỉ tiêu doanh thu, lợi nhuận, cổ tức trong nghị quyết ĐHĐCĐ | Web | Bảng 2 |
| C13 | 1.1.1 | Tin gần đây | Dự án mới, kiện tụng, đổi lãnh đạo, bị xử phạt | Web | Hôm nay |

## D. Tư thế rủi ro (10 yếu tố)
Gốc: PCF 11.1.1.1, 9.8.1.5, 8.3.1.2 · EA chặng 1. Câu hỏi chung, giá trị gợi ý theo ngành. AI đề xuất trước từ BCTC và số chuẩn ngành, chủ sửa.

Trả lời câu "anh chịu rủi ro tới đâu". PCF 9.8.1.5 yêu cầu nói bằng số: mức rủi ro tối đa được nhận. Kết quả thành 5 ngưỡng ở Bảng 7.

| Mã | PCF | Yếu tố | AI tìm hoặc hỏi gì | Nguồn | Hiện ở |
|---|---|---|---|---|---|
| D1 | EA 1 | Mục tiêu số 1 lúc này | Chọn một: tăng doanh thu, giữ biên lãi, giữ tiền mặt, đúng luật, hay khách hài lòng. Mọi phương án được chấm theo thứ tự này | Chủ, Suy luận | Hôm nay, Bảng 7 |
| D2 | 9.8.1.5 | Mức lỗ tối đa chấp nhận | Số tiền tối đa có thể mất trong năm nếu kịch bản xấu xảy ra | Chủ, BCTC | Bảng 7: ngưỡng |
| D3 | 11.1.1.1 | Tiền mặt tối thiểu | Số tháng chi phí phải luôn còn trong tài khoản | Chủ, BCTC | Bảng 6, Ngưỡng 1 |
| D4 | 11.1.1.1 | Nợ vay tối đa | Nợ vay so với vốn chủ, và so với lợi nhuận trước lãi vay | Chủ, BCTC | Bảng 6, Ngưỡng nợ |
| D5 | 11.1.1.1 | Tập trung khách hàng | Một khách lớn nhất được chiếm tối đa bao nhiêu phần doanh thu | Chủ, BCTC | Bảng 7 |
| D6 | 11.1.1.1 | Tập trung nguồn hàng và thị trường | Phụ thuộc một nhà cung cấp, một nước xuất khẩu tới mức nào thì báo động | Chủ, BCTC | Bảng 7 |
| D7 | 11.1.1.1 | Khẩu vị với việc mới | Thử nhỏ trước hay làm lớn ngay; dành tối đa bao nhiêu lợi nhuận cho việc mới | Chủ | Thị trường |
| D8 | 11.1.1.1 | Phòng ngừa tỷ giá, lãi suất, giá nguyên liệu | Đang có hợp đồng kỳ hạn, giá cố định hay để trôi | Chủ, BCTC | Bảng 7 |
| D9 | 11.1.1.1 | Ranh giới không vượt | Những điều không làm dù lời: không vay nóng, không bán dưới giá vốn, không chậm lương | Chủ | Bảng 7 |
| D10 | 8.3.1.2 | Khẩu vị từng mảng | Với tập đoàn: mỗi mảng được chịu rủi ro khác nhau | Chủ | Bảng 1, Bảng 7 |

## E. Ràng buộc (10 yếu tố)
Gốc: PCF 4.1.1.6, 4.1.6, 5.1.2.4, 7.2.1.3, 9.1. Câu hỏi chung, nội dung riêng theo ngành.

Ràng buộc là trần cứng. Động cơ không lập kế hoạch vượt trần; phương án nào vượt thì bị đánh dấu đỏ và ghi rõ vượt trần nào.

| Mã | PCF | Yếu tố | AI tìm hoặc hỏi gì | Nguồn | Hiện ở |
|---|---|---|---|---|---|
| E1 | 9.1 | Vốn | Tiền dùng được, hạn mức vay còn lại, tài sản thế chấp, khả năng gọi thêm vốn | BCTC, Chủ | Bảng 6 |
| E2 | 4.1.1.6 | Công suất | Máy, dây chuyền, mặt bằng, kho, xe | BCTN, Chủ | Bảng 3 |
| E3 | 7.2.1.3 | Con người | Số người, kỹ năng còn thiếu, thời gian tuyển, lương phải trả theo thị trường | Chủ, Web | Bảng 5 |
| E4 | 1.1.1.5 | Pháp lý và giấy phép | Thời gian xin phép, đánh giá tác động môi trường, điều kiện kinh doanh | Web, Chủ | Bảng 4, Bảng 7 |
| E5 | 3.1 | Thời gian và mùa vụ | Hạn cứng: Tết, mùa xây dựng, mùa thu hoạch, mùa tuyển sinh | Web, Chủ | Bảng 4 |
| E6 | 9.1 | Hợp đồng đang ràng buộc | Hợp đồng dài hạn, độc quyền, giá cố định | Chủ | Bảng 6, Bảng 7 |
| E7 | 9.1 | Cam kết với ngân hàng và cổ đông | Điều kiện khoản vay, cam kết cổ tức, việc phải qua đại hội cổ đông | BCTC, Web, Chủ | Bảng 6 |
| E8 | 4.1.6 | Chuỗi cung ứng và phân phối | Nguồn cung đơn lẻ, thời gian giao hàng, kho vận | Chủ, Web | Bảng 3, Bảng 4 |
| E9 | 1.2.5 | Sức của đội quản lý | Đội đang gánh được bao nhiêu việc lớn cùng lúc | Chủ | Bảng 4: số việc làm ngay |
| E10 | 1.1.3.4 | Thiếu số liệu | Số liệu nào chưa có thì kế hoạch không đo được | Chủ | Dữ liệu |

## F. Chiến lược (12 yếu tố)
Gốc: PCF 1.1.4, 1.1.5, 1.2 · EA chặng 1 và 5. Khung chung. AI soạn từ A đến E, chủ chốt.

Mỗi hướng đi so 3 phương án: giữ nguyên, A, B. Chấm theo mục tiêu số 1 ở phần D, có cột được gì và mất gì, và kiểm từng ràng buộc ở phần E.

| Mã | PCF | Yếu tố | AI tìm hoặc hỏi gì | Nguồn | Hiện ở |
|---|---|---|---|---|---|
| F1 | 1.1.4 | Tầm nhìn 3 đến 5 năm | AI soạn nháp từ lời công ty đã công bố và kết quả nghiên cứu; chủ sửa | Website, BCTN, Chủ | Thị trường |
| F2 | 1.2.1 | Sứ mệnh | Một câu | Website, Chủ | Thị trường |
| F3 | 1.1.4.2 | Người liên quan | Ai ủng hộ, ai phải hỏi, ai có thể cản, ai quyết cuối | Chủ | Hôm nay |
| F4 | 1.2.2 | Các hướng đi | Mở rộng sản phẩm, vùng mới, xuất khẩu, bán thẳng cho người dùng, liên minh, mua lại, tinh gọn, làm xanh. Mỗi hướng có giữ nguyên, A, B | Suy luận | Thị trường |
| F5 | 1.2.2.3 | Tác động lên vận hành | Mỗi phương án cần thêm máy, người, vốn bao nhiêu; có vượt ràng buộc nào không | Động cơ | Bảng 3, Bảng 5, Bảng 6 |
| F6 | 1.2.3 | Hướng dài hạn đã chọn | Hướng nào và vì sao | Chủ | Thị trường |
| F7 | 1.2.4 | Đồng bộ các bộ phận | Bán hàng, sản xuất, tài chính, nhân sự đi cùng một hướng | Động cơ | Bảng 5 |
| F8 | 1.2.5 | Cơ cấu tổ chức | Có cần thêm hay bớt bộ phận, ai giữ việc gì | Chủ | Bảng 5 |
| F9 | 1.2.6 | Mục tiêu năm và mốc gốc | Mục tiêu đặt trên số thật năm trước lấy từ BCTC | BCTC, Chủ | Bảng 2 |
| F10 | 1.2.7 | Chiến lược từng mảng | Với tập đoàn: mỗi mảng giữ, đẩy hay thu hẹp | BCTC, Chủ | Bảng 1 |
| F11 | 1.2.8 | Trải nghiệm khách | Điểm chạm, chân dung khách, chỗ khách hay phàn nàn | Web, Chủ | Rò rỉ |
| F12 | 1.1.5 | Tái cấu trúc, mua bán | Cơ hội mua lại, sáp nhập, tách hoặc bán bớt mảng | Web, Chủ | Thị trường |

## G. Thực thi và theo dõi (7 yếu tố)
Gốc: PCF 1.3, 1.4.2, 11 · EA chặng 4, 6, 7. Khung chung. Động cơ tính, chủ chốt.

Phần này biến chiến lược thành lịch 12 tháng và 5 ngưỡng, và nói rõ khi nào phải xem lại kế hoạch.

| Mã | PCF | Yếu tố | AI tìm hoặc hỏi gì | Nguồn | Hiện ở |
|---|---|---|---|---|---|
| G1 | 1.3.3 | Việc lớn và thứ tự | Danh sách việc lớn, xếp theo giá trị cho công ty và giá trị cho khách (PCF 1.3.2) | Động cơ, Chủ | Hôm nay |
| G2 | EA 6 | Làm ngay, làm tiếp, làm sau | 4 làn: kinh doanh, số liệu, công cụ, con người | Động cơ | Bảng 4 |
| G3 | 1.3.4 | Thước đo | Động lực giá trị và mốc gốc, thành 5 ngưỡng | Động cơ | Bảng 7 |
| G4 | 11 | Rủi ro và cơ hội | Mỗi dòng: khả năng xảy ra, mức thiệt, cách giảm, người giữ | Web, Chủ | Bảng 7 |
| G5 | EA 4 | Nguyên tắc | 5 đến 10 luật kiểm được. Ví dụ: đơn có biên lãi dưới mức đã chốt thì phải có người duyệt | Chủ, Suy luận | Dữ liệu |
| G6 | EA 7 | Ngoại lệ có hạn | Lệch luật nào, vì sao, ai chịu, hết hạn ngày nào | Chủ | Hôm nay |
| G7 | 1.3.6 | Điểm xem lại | Điều kiện buộc xem lại kế hoạch: giá nguyên liệu vượt mức, lãi suất tăng, mất khách lớn | Động cơ | Hôm nay: cảnh báo |

## Khuôn riêng ngành (chưa làm đợt này)
Chủ chốt chưa thêm ngành. Bảng dưới chỉ để tham khảo khi làm sau.

| Nhóm ngành | Yếu tố ngành thêm vào B | Số chuẩn | Ràng buộc thêm vào E |
|---|---|---|---|
| Sản xuất B2B (Thép, vật liệu, cơ khí, thực phẩm chế biến) | Giá nguyên liệu chính (thép: quặng sắt, than cốc, thép phế; thực phẩm: nông sản, bao bì). Chu kỳ xây dựng và bất động sản. Phòng vệ thương mại. Thuế carbon biên giới của EU với thép, xi măng, nhôm, phân bón | Mức dùng công suất, biên lãi gộp, ngày tồn kho, giá vốn mỗi tấn | Công suất lò và dây chuyền, giấy phép môi trường, nguồn điện |
| Thương mại, bán lẻ (Phân phối, chuỗi cửa hàng, bán online) | Sức mua. Giá hàng nhập và tỷ giá. Cạnh tranh từ sàn thương mại điện tử. Giá thuê mặt bằng. Mùa Tết. Hóa đơn điện tử, thuế hộ kinh doanh | Doanh thu mỗi cửa hàng, vòng quay tồn kho, biên lãi gộp, tiền thuê trên doanh thu | Mặt bằng, vốn để ôm hàng, nhà cung cấp chính |
| Dịch vụ, giáo dục (Trường, trung tâm, dịch vụ theo giờ) | Dân số trong độ tuổi, thu nhập hộ gia đình, quy định cấp phép và học phí, mùa tuyển sinh | Tỷ lệ lấp đầy lớp, học phí bình quân, tỷ lệ học viên học tiếp | Giáo viên đạt chuẩn, phòng học, giấy phép |
| Dự án, agency (Xây dựng, quảng cáo, tư vấn) | Đầu tư công, giá vật liệu xây dựng, hợp đồng đang có trong tay, tỷ lệ thắng thầu, tiến độ nghiệm thu và thu tiền | Biên lãi từng dự án, ngày thu tiền, tỷ lệ giờ tính được tiền | Bảo lãnh ngân hàng, người chủ chốt |
| Phần mềm thuê bao (Phần mềm bán theo tháng hoặc năm) | Chi tiêu cho phần mềm của doanh nghiệp, đối thủ nước ngoài, quy định dữ liệu cá nhân, thuế với dịch vụ số | Doanh thu định kỳ, tỷ lệ khách bỏ, chi phí có một khách, số tháng hoàn vốn mỗi khách | Đội kỹ thuật, hạ tầng máy chủ |
