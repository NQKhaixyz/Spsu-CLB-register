import type { FormQuestion } from "../../lib/form-questions";

// Legacy regulation quiz used to verify existing attendance and scoring behavior.
export const regulationFormTemplate = {
  title: "Quy chế ĐHBK Hà Nội",
  questions: [
    {
      "prompt": "Theo Khoản 6 Điều 2 Quy chế đào tạo, khối lượng học tập tối thiểu của chương trình đào tạo trình độ Tiến sĩ đối với người học đã có bằng Thạc sĩ là:",
      "options": [
        "106 tín chỉ",
        "90 tín chỉ",
        "120 tín chỉ",
        "151 tín chỉ"
      ],
      "correct": 0,
      "explanation": "Bảng Khoản 6 Điều 2: Tiến sĩ đối với người tốt nghiệp thạc sĩ có thời gian 3 năm và khối lượng tối thiểu 106 tín chỉ."
    },
    {
      "prompt": "Theo Khoản 6 Điều 2 Quy chế đào tạo, người học tốt nghiệp Đại học khi trúng tuyển thẳng vào chương trình đào tạo Tiến sĩ có thời gian và khối lượng học tập chuẩn tối thiểu là:",
      "options": [
        "4 năm và 151 tín chỉ",
        "3 năm và 106 tín chỉ",
        "4 năm và 132 tín chỉ",
        "5 năm và 180 tín chỉ"
      ],
      "correct": 0,
      "explanation": "Bảng Khoản 6 Điều 2: Tiến sĩ đối với người tốt nghiệp đại học có thời gian 4 năm và khối lượng tối thiểu 151 tín chỉ."
    },
    {
      "prompt": "Sinh viên Thắng học chương trình Cử nhân (chuẩn 4 năm). Tính đến hết học kỳ 2025.2, Thắng đã học hết thời gian kế hoạch chuẩn cộng thêm 5 học kỳ chính chậm tiến độ mà vẫn còn nợ 12 tín chỉ chuyên ngành chưa hoàn thành. Theo Điểm b Khoản 3 Điều 19 kết hợp Điểm a Khoản 3 Điều 3 Quy chế đào tạo, biện pháp xử lý học vụ đối với Thắng là:",
      "options": [
        "Bị xử lý buộc thôi học do học chậm tiến độ quá thời gian cho phép",
        "Được tự động gia hạn thêm 2 học kỳ chính",
        "Tự động chuyển sang chương trình Kỹ sư",
        "Hoãn xét thôi học để chờ đợt tốt nghiệp hè"
      ],
      "correct": 0,
      "explanation": "Điểm b Khoản 3 Điều 19: Buộc thôi học khi sinh viên học chậm tiến độ quá thời gian cho phép theo Điểm a Khoản 3 Điều 3 (quá 5 học kỳ chính đối với chương trình cử nhân)."
    },
    {
      "prompt": "Theo Điểm a Khoản 3 Điều 3 Quy chế đào tạo, người học được phép xét tốt nghiệp sớm hơn so với thời gian chuẩn khi đáp ứng điều kiện nào?",
      "options": [
        "Đã đáp ứng toàn bộ các điều kiện tốt nghiệp của chương trình đào tạo",
        "Đã hoàn thành ít nhất 3 năm học tại trường",
        "Có điểm trung bình tích lũy CPA đạt loại Xuất sắc",
        "Có đơn bảo lãnh và xác nhận của cố vấn học tập"
      ],
      "correct": 0,
      "explanation": "Điểm a Khoản 3 Điều 3: Người học được phép tốt nghiệp sớm hơn khi đã đáp ứng toàn bộ điều kiện tốt nghiệp của CTĐT."
    },
    {
      "prompt": "Theo Khoản 4 Điều 14 Quy chế đào tạo, thời hạn Giám đốc ĐHBK Hà Nội ra quyết định công nhận tốt nghiệp và cấp bằng tốt nghiệp cho sinh viên đủ điều kiện là bao lâu?",
      "options": [
        "Trong thời hạn 03 tháng tính từ thời điểm đáp ứng đầy đủ điều kiện tốt nghiệp và hoàn thành nghĩa vụ liên quan",
        "Trong thời hạn 01 tháng",
        "Trong thời hạn 02 tháng",
        "Trong thời hạn 06 tháng"
      ],
      "correct": 0,
      "explanation": "Khoản 4 Điều 14: Những sinh viên đủ điều kiện tốt nghiệp được Giám đốc ĐHBK Hà Nội ra quyết định công nhận tốt nghiệp và cấp bằng tốt nghiệp trong thời hạn 03 tháng tính từ thời điểm sinh viên đáp ứng đầy đủ điều kiện tốt nghiệp và hoàn thành các nghĩa vụ liên quan."
    },
    {
      "prompt": "Theo Khoản 5 Điều 14 Quy chế đào tạo, sinh viên đã hết thời gian học tập tối đa nhưng chưa đủ điều kiện tốt nghiệp do thiếu học phần nào thì được phép gia hạn để hoàn thiện?",
      "options": [
        "Chưa hoàn thành các học phần Giáo dục thể chất hoặc Giáo dục quốc phòng - an ninh",
        "Thiếu Đồ án tốt nghiệp / Khóa luận tốt nghiệp",
        "Thiếu các học phần chuyên ngành tự chọn bắt buộc",
        "Chưa đạt chuẩn Tin học văn phòng"
      ],
      "correct": 0,
      "explanation": "Khoản 5 Điều 14: Sinh viên đã hết thời gian học tập tối đa theo quy định tại Khoản 3 Điều 3 nhưng chưa đủ điều kiện do chưa hoàn thành học phần GDQP-AN hoặc GDTC thì được phép hoàn thiện."
    },
    {
      "prompt": "Theo Điểm b Khoản 3 Điều 19 Quy chế đào tạo, ngoài trường hợp bị cảnh báo mức 3 hai lần liên tiếp, sinh viên bị buộc thôi học khi:",
      "options": [
        "Bị kỷ luật khiển trách 2 lần trong toàn khóa học",
        "Học chậm tiến độ quá thời gian cho phép, hoặc không còn đủ khả năng tốt nghiệp trong thời gian cho phép theo Khoản 3 Điều 3",
        "Không tham gia tuần sinh hoạt công dân sinh viên đầu năm",
        "Nộp chậm học phí quá 30 ngày so với hạn thông báo"
      ],
      "correct": 1,
      "explanation": "Điểm b Khoản 3 Điều 19: Sinh viên học chậm tiến độ quá thời gian cho phép, hoặc không còn đủ khả năng tốt nghiệp trong thời gian cho phép theo quy định tại khoản 3 Điều 3 của Quy chế này."
    },
    {
      "prompt": "Theo Khoản 1 Điều 19 Quy chế đào tạo, việc đánh giá kết quả học tập để xác định mức độ cảnh báo học tập (CBHT) đối với sinh viên được thực hiện vào thời điểm nào?",
      "options": [
        "Ngay sau khi kết thúc đợt thi giữa kỳ",
        "Vào thời điểm cuối mỗi học kỳ chính",
        "Sau khi kết thúc mỗi học kỳ hè",
        "Định kỳ một lần vào cuối mỗi năm học"
      ],
      "correct": 1,
      "explanation": "Khoản 1 Điều 19: Kết quả học tập được đánh giá vào cuối mỗi học kỳ chính để xác định mức độ cảnh báo học tập với sinh viên."
    },
    {
      "prompt": "Theo Điểm e Khoản 1 Điều 19 Quy chế đào tạo, việc xét cảnh báo học tập đối với học kỳ hè được quy định như thế nào?",
      "options": [
        "Xét nâng hoặc hạ mức cảnh báo bình thường như học kỳ chính",
        "Không xét cảnh báo học tập đối với học kỳ hè",
        "Chỉ xét nâng mức cảnh báo học tập nếu có học phần bị điểm F",
        "Chỉ xét buộc thôi học nếu sinh viên trượt tất cả các môn đăng ký hè"
      ],
      "correct": 1,
      "explanation": "Điểm e Khoản 1 Điều 19 quy định rõ: \"Không xét cảnh báo học tập với học kỳ hè\"."
    },
    {
      "prompt": "Theo Điểm a Khoản 1 Điều 19 Quy chế đào tạo, sinh viên bị nâng MỘT mức cảnh báo học tập khi có số tín chỉ không đạt trong học kỳ là:",
      "options": [
        "Lớn hơn 4 tín chỉ",
        "Lớn hơn 8 tín chỉ",
        "Lớn hơn 12 tín chỉ",
        "Lớn hơn 16 tín chỉ"
      ],
      "correct": 1,
      "explanation": "Điểm a Khoản 1 Điều 19: Nâng một mức cảnh báo học tập đối với sinh viên có số TC không đạt trong học kỳ lớn hơn 8."
    },
    {
      "prompt": "Sinh viên Khánh đang bị cảnh báo học tập mức 2 tại thời điểm kết thúc năm học (sau kỳ 2). Khi đăng ký học tập cho học kỳ 1 của năm học tiếp theo, Khánh học CTĐT chuẩn thì được đăng ký tối đa bao nhiêu tín chỉ theo Điểm a Khoản 2 Điều 19 Quy chế đào tạo?",
      "options": [
        "12 tín chỉ",
        "14 tín chỉ",
        "18 tín chỉ",
        "24 tín chỉ"
      ],
      "correct": 1,
      "explanation": "Điểm a Khoản 2 Điều 19: Sinh viên CTĐT chuẩn bị cảnh báo từ mức 2 trở lên bị hạn chế khối lượng tại kỳ 1 năm học: được đăng ký tối đa 14 TC và tối thiểu 8 TC."
    },
    {
      "prompt": "Sinh viên Trang học chương trình ELITECH, đang bị cảnh báo học tập mức 2. Tại học kỳ 1 năm học tiếp theo, theo Điểm b Khoản 2 Điều 19 Quy chế đào tạo, Trang được đăng ký khối lượng tín chỉ trong khoảng nào?",
      "options": [
        "Từ 8 đến 14 tín chỉ",
        "Từ 8 đến 18 tín chỉ",
        "Từ 12 đến 24 tín chỉ",
        "Từ 10 đến 18 tín chỉ"
      ],
      "correct": 1,
      "explanation": "Điểm b Khoản 2 Điều 19: Sinh viên chương trình ELITECH bị hạn chế khối lượng được đăng ký tối đa 18 TC và tối thiểu 8 TC cho một học kỳ chính."
    },
    {
      "prompt": "Theo Khoản 1 Điều 1 Quy chế đào tạo (Quyết định số 5445/QĐ-ĐHBK), quy chế này quy định về công tác đào tạo đối với các khóa đào tạo theo những hình thức nào của Đại học Bách khoa Hà Nội?",
      "options": [
        "Chỉ hình thức chính quy",
        "Chỉ hình thức vừa làm vừa học (VLVH)",
        "Hình thức chính quy và vừa làm vừa học (VLVH)",
        "Hình thức chính quy và đào tạo từ xa"
      ],
      "correct": 2,
      "explanation": "Khoản 1 Điều 1 Quy chế đào tạo: \"Quy chế này quy định về công tác đào tạo đối với các khóa đào tạo theo hình thức chính quy, vừa làm vừa học (VLVH) và cấp văn bằng cử nhân, kỹ sư, thạc sĩ hoặc tiến sĩ của Đại học Bách khoa Hà Nội.\""
    },
    {
      "prompt": "Theo Điểm a Khoản 5 Điều 4 Quy chế đào tạo, hai học phần được xem xét công nhận là học phần tương đương khi có nội dung chuyên môn trùng lặp tối thiểu bao nhiêu phần trăm?",
      "options": [
        "Tối thiểu 50%",
        "Tối thiểu 60%",
        "Tối thiểu 70%",
        "Tối thiểu 80%"
      ],
      "correct": 2,
      "explanation": "Điểm a Khoản 5 Điều 4 Quy chế đào tạo: \"Hai học phần được coi là tương đương khi có nội dung chuyên môn trùng lặp tối thiểu 70%.\""
    },
    {
      "prompt": "Theo Khoản 7 Điều 5 Quy chế đào tạo, đối với các chương trình đào tạo Cử nhân và Kỹ sư, mức điểm đạt của một học phần thông thường (không phải đồ án, khóa luận tốt nghiệp) là từ điểm chữ nào trở lên?",
      "options": [
        "Từ điểm F trở lên",
        "Từ điểm C trở lên",
        "Từ điểm D trở lên",
        "Từ điểm B trở lên"
      ],
      "correct": 2,
      "explanation": "Khoản 7 Điều 5 Quy chế đào tạo: Đối với chương trình đào tạo Cử nhân và Kỹ sư, mức điểm đạt của học phần thông thường được quy định từ điểm D trở lên."
    },
    {
      "prompt": "Theo Điều 48 Quy chế đào tạo ban hành kèm theo Quyết định số 5445/QĐ-ĐHBK, quy chế này chính thức có hiệu lực thi hành từ thời điểm nào?",
      "options": [
        "Từ học kỳ 1 năm học 2024 – 2025",
        "Từ học kỳ 2 năm học 2024 – 2025",
        "Từ học kỳ 1 năm học 2025 – 2026",
        "Từ học kỳ 1 năm học 2026 – 2027"
      ],
      "correct": 2,
      "explanation": "Điều 48 Quy chế đào tạo: \"Quy chế này có hiệu lực thi hành từ học kỳ 1 năm học 2025-2026 và thay thế Quy chế Đào tạo ban hành kèm theo Quyết định số 4600/QĐ-ĐHBK ngày 09/6/2023 của Giám đốc ĐHBK Hà Nội.\""
    },
    {
      "prompt": "Theo Khoản 2 Điều 2 Quy chế công tác sinh viên (Quyết định số 10370/QĐ-ĐHBK), quy chế này áp dụng đối với đối tượng sinh viên đại học nào của Đại học Bách khoa Hà Nội?",
      "options": [
        "Sinh viên hình thức vừa làm vừa học",
        "Sinh viên đại học chính quy văn bằng thứ hai",
        "Sinh viên đại học hình thức đào tạo chính quy văn bằng thứ nhất",
        "Sinh viên hệ đào tạo từ xa"
      ],
      "correct": 2,
      "explanation": "Khoản 2 Điều 2 Quy chế công tác sinh viên: \"Quy chế này áp dụng đối với các đơn vị, cá nhân và sinh viên đại học hình thức đào tạo chính quy văn bằng thứ nhất của Đại học Bách khoa Hà Nội.\""
    },
    {
      "prompt": "Theo Điều 8 Quy chế công tác sinh viên, đại diện cho một lớp sinh viên là ban cán sự lớp gồm lớp trưởng và tối đa bao nhiêu lớp phó?",
      "options": [
        "Không có lớp phó",
        "Tối đa 01 lớp phó",
        "Tối đa 02 lớp phó",
        "Tối đa 03 lớp phó"
      ],
      "correct": 2,
      "explanation": "Điều 8 Quy chế công tác sinh viên: \"Đại diện cho lớp sinh viên là ban cán sự lớp gồm lớp trưởng và tối đa 2 lớp phó.\""
    },
    {
      "prompt": "Theo Khoản 1 Điều 51 Quy chế công tác sinh viên, cán bộ quản lý lớp sinh viên (QLLSV) do ai có thẩm quyền phân công, cử làm nhiệm vụ tại đơn vị quản ngành?",
      "options": [
        "Lớp trưởng lớp sinh viên",
        "Bí thư Đoàn Thanh niên Đại học",
        "Trưởng ban Ban Công tác sinh viên",
        "Trưởng đơn vị quản ngành"
      ],
      "correct": 3,
      "explanation": "Khoản 1 Điều 51 Quy chế công tác sinh viên: \"Cán bộ QLLSV là cán bộ giảng dạy, cán bộ hành chính hoặc cán bộ kỹ thuật đang công tác tại đơn vị quản ngành do trưởng đơn vị quản ngành cử làm công tác QLLSV.\""
    },
    {
      "prompt": "Theo Điểm a Khoản 2 Điều 23 Quy chế công tác sinh viên, nếu sinh viên bị xử lý kỷ luật bằng hình thức khiển trách thì kết quả đánh giá rèn luyện của sinh viên đó không vượt quá loại nào?",
      "options": [
        "Loại Xuất sắc",
        "Loại Tốt",
        "Loại Trung bình",
        "Loại Khá"
      ],
      "correct": 3,
      "explanation": "Điểm a Khoản 2 Điều 23 Quy chế công tác sinh viên: \"Sinh viên bị kỷ luật bằng hình thức khiển trách thì kết quả rèn luyện không vượt quá loại khá; sinh viên bị kỷ luật từ hình thức cảnh cáo trở lên thì kết quả rèn luyện không vượt quá loại trung bình;\""
    },
    {
      "prompt": "Theo Quy định về chuẩn ngoại ngữ đối với sinh viên đại học hệ chính quy của Đại học Bách khoa Hà Nội (áp dụng từ khóa K68 trở về sau), chứng chỉ ngoại ngữ dùng để xét đạt chuẩn đầu ra tốt nghiệp cần đánh giá đủ mấy kỹ năng?",
      "options": [
        "01 kỹ năng bất kỳ",
        "02 kỹ năng (Nghe – Đọc)",
        "03 kỹ năng (Nghe – Nói – Đọc)",
        "04 kỹ năng (Nghe – Nói – Đọc – Viết)"
      ],
      "correct": 3,
      "explanation": "Quy định chuẩn ngoại ngữ ĐHBK Hà Nội: Các chứng chỉ quốc tế dùng để quy đổi tương đương chuẩn đầu ra tốt nghiệp phải đánh giá đầy đủ 4 kỹ năng Nghe, Nói, Đọc, Viết."
    },
    {
      "prompt": "Theo Quy định về xét cấp Học bổng Khuyến khích học tập (KKHT) của Đại học Bách khoa Hà Nội, mức giá trị học bổng loại Xuất sắc (loại A) được tính bằng bao nhiêu lần mức học bổng loại Khá (loại C)?",
      "options": [
        "Bằng 1,0 lần mức học bổng loại Khá",
        "Bằng 1,2 lần mức học bổng loại Khá",
        "Bằng 1,3 lần mức học bổng loại Khá",
        "Bằng 1,5 lần mức học bổng loại Khá"
      ],
      "correct": 3,
      "explanation": "Quy định xét cấp Học bổng KKHT ĐHBK Hà Nội: Học bổng loại Khá (loại C) tương đương mức học phí phải đóng; loại Giỏi (loại B) bằng 1,2 lần loại Khá; loại Xuất sắc (loại A) bằng 1,5 lần loại Khá."
    },
    {
      "prompt": "Theo Sổ tay sinh viên Đại học Bách khoa Hà Nội, khi cần xin cấp các loại giấy tờ hành chính như Giấy chứng nhận sinh viên, Giấy giới thiệu, Giấy vay vốn ngân hàng hoặc Giấy làm thẻ xe buýt, sinh viên liên hệ trực tiếp tại đơn vị nào?",
      "options": [
        "Văn phòng Đoàn Thanh niên – Hội Sinh viên",
        "Trung tâm Dịch vụ và Hỗ trợ Bách khoa",
        "Ban Đào tạo (nhà C1)",
        "Ban Công tác Sinh viên (nhà C1)"
      ],
      "correct": 3,
      "explanation": "Sổ tay sinh viên ĐHBK Hà Nội (Mục Cấp giấy tờ cho sinh viên): Ban Công tác Sinh viên (tầng 1 nhà C1) là đơn vị đầu mối tiếp nhận và cấp các loại giấy tờ chứng nhận, giấy giới thiệu, hồ sơ vay vốn, thẻ xe buýt cho sinh viên."
    }
  ] satisfies FormQuestion[],
};
