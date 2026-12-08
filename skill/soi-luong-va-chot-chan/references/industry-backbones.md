# Bốn luồng xương sống theo ngành

Mỗi ngành có đúng 4 luồng. Mỗi luồng ghi: các bước chính, chỗ hay rò tiền, chốt chặn rẻ nên có. Không đem luồng ngành này nói cho ngành khác.

## 1. Vận tải, logistics, container (slug ngành: logistics)
1. **Nhận chuyến tới thu tiền** (`nhan-chuyen-toi-thu-tien`): khách hỏi giá, báo giá, nhận lệnh, giao chuyến, biên bản giao, xuất hóa đơn, đối chiếu công nợ, thu tiền. Rò: báo giá không tính xe chạy rỗng chiều về và phí chờ cảng; thu tiền chậm 45–60 ngày. Chốt: bảng giá có cột rỗng chiều về, hạn mức nợ theo khách.
2. **Điều xe và chạy chuyến** (`dieu-xe-va-chay-chuyen`): nhận lệnh, ghép xe và tài xế, lấy container, chạy, giao, trả vỏ, chốt chuyến. Rò: xe chờ lệnh, trả vỏ trễ bị phạt, chạy rỗng. Chốt: ghép hàng chiều về trước khi xuất bến.
3. **Chi phí chuyến và nhiên liệu** (`chi-phi-chuyen-va-nhien-lieu`): tạm ứng tài xế, đổ dầu, phí cầu đường, nâng hạ, quyết toán chuyến. Rò: dầu và phí lẻ ghi tay, quyết toán chậm. Chốt: định mức dầu theo tuyến, chứng từ chụp ngay.
4. **Tiền, công nợ và lương** (`tien-cong-no-va-luong`): đối chiếu, thu, trả nhà cung cấp, bảo dưỡng, lương tài xế. Rò: thu chưa về đã phải trả. Chốt: lịch thu trả hằng tuần.

## 2. Sản xuất, bao bì (manufacturing)
1. **Đơn hàng tới thu tiền** (`don-hang-toi-thu-tien`): báo giá, cọc, chốt mẫu, lệnh sản xuất, giao, hóa đơn, thu. Rò: nhận đơn làm riêng không cọc, đổi mẫu giữa chừng. Chốt: cọc 30% cho đơn riêng.
2. **Mua vật tư tới thanh toán** (`mua-vat-tu-toi-thanh-toan`): dự báo, đặt hàng, nhập kho, kiểm, thanh toán. Rò: mua dư tồn lâu, trượt giá. Chốt: đối chiếu đơn mua, phiếu nhập, hóa đơn.
3. **Lập lịch và chạy xưởng** (`lap-lich-va-chay-xuong`): xếp lịch máy, đổi khuôn, chạy ca, kiểm chất lượng, nhập kho thành phẩm. Rò: đổi khuôn nhiều, phế phẩm. Chốt: gom đơn cùng khuôn, kiểm đầu ca.
4. **Tiền, kho và lương xưởng** (`tien-kho-va-luong-xuong`): kiểm kho, giá thành, công nợ, lương sản phẩm. Rò: hao hụt không ai nhận. Chốt: kiểm kho cuối tuần có hai người.

## 3. Bán lẻ, ăn uống (retail_fnb)
1. **Bán hàng tới két tiền** (`ban-hang-toi-ket-tien`): khách gọi, tính tiền, nhận tiền, in hóa đơn, chốt ca, nộp két. Rò: giảm giá tay, hủy món, tiền mặt thất thoát. Chốt: chốt ca có hai người, báo cáo hủy.
2. **Nhập hàng tới thanh toán** (`nhap-hang-toi-thanh-toan`): đặt hàng, nhận, kiểm, nhập kho, thanh toán. Rò: nhận thiếu, giá nhập đổi. Chốt: cân kiểm tại chỗ.
3. **Kho và hao hụt** (`kho-va-hao-hut`): kiểm kho, hạn dùng, hủy hàng, điều chuyển. Rò: hàng hết hạn, thất thoát. Chốt: kiểm kho nhanh hằng tuần.
4. **Ca làm và tiền lương** (`ca-lam-va-tien-luong`): xếp ca, chấm công, lương, thưởng. Rò: dư giờ, thưởng theo doanh thu thô. Chốt: bảng ca theo giờ cao điểm.

## 4. Bán sỉ, phân phối (wholesale)
1. **Đơn đại lý tới thu tiền** (`don-dai-ly-toi-thu-tien`): nhận đơn, kiểm hạn mức nợ, xuất kho, giao, hóa đơn, thu. Rò: xuất chịu quá hạn mức. Chốt: khóa xuất khi nợ vượt hạn mức.
2. **Nhập hàng tới thanh toán** (`nhap-hang-toi-thanh-toan-si`): dự báo, đặt, nhận, kiểm, trả. Rò: tồn nhiều mặt hàng chậm. Chốt: tồn tối đa theo mặt hàng.
3. **Kho và giao hàng** (`kho-va-giao-hang`): soạn hàng, lên xe, giao, ký nhận, trả hàng. Rò: giao sai, hàng trả. Chốt: ký nhận có ảnh.
4. **Công nợ đại lý và tiền mặt** (`cong-no-dai-ly-va-tien-mat`): đối chiếu, nhắc nợ, chiết khấu, thu. Rò: chiết khấu cuối kỳ không tính trước. Chốt: bảng tuổi nợ hằng tuần.

## 5. Xây dựng (construction)
1. **Hợp đồng tới nghiệm thu thu tiền** (`hop-dong-toi-nghiem-thu-thu-tien`): báo giá, ký hợp đồng, tạm ứng, thi công, nghiệm thu, quyết toán, thu. Rò: phát sinh không ký xác nhận. Chốt: biên bản phát sinh trước khi làm.
2. **Mua vật tư tới công trình** (`mua-vat-tu-toi-cong-trinh`): dự toán vật tư, đặt, giao, nhận, kiểm. Rò: hao hụt, giao dư. Chốt: định mức theo hạng mục.
3. **Nhân công và nhà thầu phụ** (`nhan-cong-va-nha-thau-phu`): giao khoán, chấm công, nghiệm thu khối lượng, thanh toán. Rò: trả trước khối lượng. Chốt: trả theo nghiệm thu.
4. **Dòng tiền công trình** (`dong-tien-cong-trinh`): tạm ứng, thanh toán đợt, giữ lại bảo hành, chi phí chung. Rò: ứng tiền công trình này đi bù công trình khác. Chốt: sổ tiền theo từng công trình.

## 6. Dịch vụ cho doanh nghiệp (b2b_services)
1. **Khách tiềm năng tới ký hợp đồng** (`khach-tiem-nang-toi-ky-hop-dong`): liên hệ, tư vấn, báo giá, ký. Rò: tư vấn miễn phí kéo dài. Chốt: phạm vi công việc viết rõ.
2. **Thực hiện dự án** (`thuc-hien-du-an`): khởi động, giao việc, báo cáo, nghiệm thu. Rò: làm quá phạm vi. Chốt: yêu cầu thêm phải có báo giá thêm.
3. **Tính giờ và xuất hóa đơn** (`tinh-gio-va-xuat-hoa-don`): ghi giờ, tổng hợp, hóa đơn, thu. Rò: giờ làm không ghi. Chốt: ghi giờ hằng ngày.
4. **Thu tiền và lương** (`thu-tien-va-luong`): nhắc, thu, lương chuyên viên, thưởng. Rò: thưởng theo doanh thu ký thay vì tiền thu. Chốt: thưởng chỉ tính trên tiền đã thu.

## 7. Giáo dục, đào tạo (education)
1. **Tuyển sinh tới nhập học** (`tuyen-sinh-toi-nhap-hoc`): tư vấn, học thử, đăng ký, đóng phí. Rò: tư vấn xong không chốt. Chốt: theo dõi 72 giờ sau học thử.
2. **Thu học phí** (`thu-hoc-phi`): lập danh sách, nhắc, thu, hoàn phí. Rò: nợ học phí kéo dài, hoàn phí không rõ quy định. Chốt: lịch nhắc cố định và quy định hoàn phí.
3. **Xếp lớp và giáo viên** (`xep-lop-va-giao-vien`): xếp lớp, lịch dạy, dạy thay, điểm danh. Rò: lớp ít học viên, giáo viên chờ. Chốt: ngưỡng sĩ số mở lớp.
4. **Lương giáo viên và chi phí cơ sở** (`luong-giao-vien-va-chi-phi-co-so`): chấm giờ dạy, lương, thuê mặt bằng. Rò: trả theo giờ cam kết không theo giờ dạy. Chốt: đối chiếu giờ dạy hằng tháng.

## 8. Y tế, phòng khám (healthcare)
1. **Đặt lịch tới thanh toán** (`dat-lich-toi-thanh-toan`): đặt lịch, đón, khám, chỉ định, thanh toán. Rò: khách hẹn bỏ, chỉ định không thu đủ. Chốt: nhắc lịch 24 giờ, thu trước dịch vụ.
2. **Thuốc và vật tư** (`thuoc-va-vat-tu`): nhập, hạn dùng, xuất, kiểm kho. Rò: hết hạn, hao hụt. Chốt: kiểm hạn dùng hằng tuần.
3. **Hồ sơ và bảo hiểm** (`ho-so-va-bao-hiem`): lập hồ sơ, gửi bảo hiểm, đối chiếu, thanh toán. Rò: hồ sơ bị trả lại. Chốt: kiểm hồ sơ trước khi gửi.
4. **Nhân sự và ca trực** (`nhan-su-va-ca-truc`): xếp ca, chấm công, lương, tuân thủ giấy phép. Rò: tăng ca không kiểm soát. Chốt: bảng ca theo lượt khám.
