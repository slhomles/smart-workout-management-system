# 01. Nguồn dữ liệu

> Người đọc: hội đồng chấm đồ án và nhóm. Mọi dữ liệu là **dữ liệu công khai** có nhãn; nhóm không tự quay hay tự gán nhãn trong đợt
> này. Thông tin dưới đây được kiểm trực tiếp trên file tải về ngày 11/12/2026. Danh sách máy đọc được (URL, SHA-256, giấy phép, trích
> dẫn) nằm ở `datasets/public/manifest.json`.

## 1. Tiêu chí chọn

1. Có nhãn vị trí khớp 2D theo từng khung, hoặc tư thế 3D, do người gán hay đo bằng nhiều camera, để làm ground truth.
2. Có động tác tập luyện trùng hoặc gần với các bài app hỗ trợ (squat, push-up, pull-up, bench press, lunge, plank).
3. Có nhãn lỗi kỹ thuật, để kiểm luật bắt lỗi (không bắt buộc).
4. Cho phép dùng cho nghiên cứu, tải được ngay hoặc trong vài ngày.

## 2. Bộ dữ liệu được dùng

| Bộ dữ liệu | Nội dung (đã kiểm trên file) | Dùng cho | Giấy phép, trích dẫn |
|---|---|---|---|
| **Penn Action** (Zhang, Zhu, Derpanis, ICCV 2013) | 2.326 video, 15 hành động. Có `squats`, `push_ups`, `pull_ups`, `bench_press`, `clean_and_jerk`, `jumping_jacks`, `sit_ups` cùng 8 hành động thể thao khác. 13 khớp 2D gán nhãn **từng khung** kèm cờ thấy/không thấy; khung bao người; góc nhìn thô (`pose`); cờ train/test chính thức. Ảnh tối đa 640 × 480 | E1, E2, E4 (báo cáo trên test); E6 ROM, E9 (huấn luyện trên train) | Dùng cho nghiên cứu, trích dẫn bài báo ICCV 2013. Không phân phối lại dữ liệu |
| **COCO val2017**, person keypoints (Lin et al., ECCV 2014) | 17 khớp 2D gán nhãn trên ảnh tự nhiên. Chỉ dùng người có khung bao ≥ 96 × 96 px và ≥ 8/12 khớp được gán nhãn | E1 (mốc so sánh chung với các công bố khác), E9 (kiểm tra mô hình có "quên" sau fine-tune) | Annotation CC BY 4.0; ảnh theo điều khoản Flickr của từng ảnh |
| **EC3D** (Zhao et al., ACCV 2022) | 3 bài (squat, lunge, plank), 4 người tập, 371 chuỗi; mỗi chuỗi là một rep có nhãn đúng hoặc nhãn lỗi. Tư thế 3D có 25 khớp theo bố cục OpenPose BODY_25 (tác giả dựng từ 4 camera), 30 fps | E3 (mô phỏng góc camera), E6 ROC (3 người đầu), E8 (người thứ 4) | Dữ liệu công bố kèm bài báo; dùng cho nghiên cứu, trích dẫn bài báo |
| RepCount-A (Hu et al., CVPR 2022) | Video tập luyện có nhãn số rep và biên từng chu kỳ | E7, **chỉ khi kịp** | Dùng cho nghiên cứu học thuật |

Fitness-AQA (Parmar et al., ECCV 2022) có nhãn lỗi do huấn luyện viên gán cho back squat, overhead press, barbell row. Bộ này phải
điền đơn xin phép nên không nằm trên đường găng; có thì bổ sung vào E8.

## 3. File, dung lượng, mã băm

| Bộ dữ liệu | File | Dung lượng (byte) | SHA-256 | Nguồn tải |
|---|---|---|---|---|
| Penn Action | `Penn_Action.tar.gz` | 3.235.203.923 | `e3e41bd99deb7b3beb9785f78b209de272bb0fa60ff4432ffa88118907a797de` | <https://www.cis.upenn.edu/~kostas/Penn_Action.tar.gz> |
| COCO val2017 | `val2017.zip` | 815.585.330 | `4f7e2ccb2866ec5041993c9cf2a952bbed69647b115d0f74da7ce8f4bef82f05` | <http://images.cocodataset.org/zips/val2017.zip> |
| COCO val2017 | `annotations_trainval2017.zip` | 252.907.541 | `113a836d90195ee1f884e704da6304dfaaecff1f023f49b6ca93c4aaae470268` | <http://images.cocodataset.org/annotations/annotations_trainval2017.zip> |
| EC3D | `data_3D.pickle` | 21.448.352 | `a05c8b4f55f2f43637d2d6cbf40722807ea780f47e84090470bd100c927ebbdf` | Repo GitHub của tác giả, `data/EC3D/data_3D.pickle` |

Model của app (MediaPipe Pose Landmarker, Google) dùng để đánh giá:

| Biến thể | SHA-256 của file `.task` (`float16/1`) |
|---|---|
| Lite | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |
| Full (app đang dùng) | `5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1` |
| Heavy | `64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b` |

## 4. Ghi chú khi trinh sát dữ liệu

- **Penn Action** (kiểm trên cả 2.326 file nhãn):
  - **Tên hành động trong file khác trang chủ:** `squat`, `pushup`, `pullup`, `situp`, `bowl`, `strum_guitar` thay vì `squats`,
    `push_ups`, `pull_ups`… Công cụ dùng đúng tên trong file.
  - **Số video theo lớp:** 1.258 video train, 1.068 video test. Lớp tập luyện (train/test): squat 114/117, pushup 104/107,
    pullup 98/101, bench_press 69/71, clean_and_jerk 43/45, jumping_jacks 56/56, situp 50/50.
  - **Góc nhìn thô** `pose` có 4 giá trị `front`, `back`, `left`, `right`. Chỉ `left`/`right` là góc nghiêng mà app yêu cầu.
  - **Khung bao** có dạng [x1, y1, x2, y2]: mép phải chỉ cách khớp xa nhất trung vị 8 px. `dimensions` có dạng [cao, rộng, số khung];
    khoảng 6% video ghi chiều rộng lệch 1 px so với ảnh thật, nên công cụ dùng kích thước ảnh thật.
  - **Khớp bị che** vẫn có toạ độ do người gán ước lượng (469.447 điểm nằm trong ảnh, chỉ 54 điểm nằm ngoài). Mặc định chỉ chấm khớp
    thấy rõ.
  - **Quy ước trái/phải ngược với tài liệu.** Trang chủ ghi thứ tự 13 khớp: 1 head, 2 left_shoulder, 3 right_shoulder, …,
    12 left_ankle, 13 right_ankle. Nhưng khi vẽ khung xương lên ảnh, khớp ghi `left` thực tế là **bên phải của người**:
    - video nhìn chính diện: khớp `left` nằm bên trái ảnh ở 398/461 video;
    - video nhìn sau lưng: khớp `left` nằm bên phải ảnh ở 476/566 video.

    Công cụ đảo trái/phải theo quy ước số đông này. Khoảng 15% video còn lại không nhất quán, có cả video tự mâu thuẫn giữa các khung;
    đây là nhiễu nhãn. Vì vậy E1 báo song song PCK "chặt" và PCK "chịu lật": mỗi khung chọn hướng trái/phải của nhãn khớp hơn với dự
    đoán, lật cả khung một lần. Sai số góc (E2) được đo trên đúng chi mà model dùng. Trước khi fine-tune (E9), nhãn train được căn
    trái/phải theo dự đoán của model gốc để không dạy model nhầm trái/phải.
- **EC3D:**
  - File pickle chỉ yêu cầu ba lớp của numpy, nên được nạp bằng bộ giải chỉ cho phép đúng ba lớp đó (không chạy mã lạ).
  - Trục z hướng lên. Tư thế đã được tác giả căn giữa ở hông và chuẩn hoá độ dài xương, nên chỉ dùng góc và tỉ lệ.
  - Bảng ý nghĩa nhãn được suy ra từ thứ tự lớp trong bài báo và khớp tập nhãn của từng bài trong file:
    1 đúng, 2 chân quá rộng, 3 gối đổ vào, 4 chưa đủ sâu, 5 gập thân, 6 gối vượt mũi chân, 7 võng lưng, 8 gù lưng.
  - Nhãn 10 (9 chuỗi squat) không được bài báo mô tả, nên bị loại.
  - Người tập `Vidit` (88 chuỗi) là tập test, khớp "Subject 4" của bài báo.
- **Model card "MediaPipe BlazePose GHUM 3D"** (Google, ngày 16/04/2021,
  <https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf>, đọc ngày 11/12/2026):
  - **Chỉ số:** PDJ, còn gọi là PCK@0,2. Một khớp đúng khi trạng thái thấy dự đoán khớp nhãn **và** sai số 2D, chuẩn hoá theo
    "đường kính thân" 2D, nhỏ hơn 20%.
  - **Dữ liệu đánh giá:** 1.400 ảnh chụp bằng camera sau của điện thoại, 100 ảnh cho mỗi vùng trong 14 vùng địa lý. Ảnh lấy cùng nguồn
    với dữ liệu huấn luyện và **không công khai**.
  - **PDJ trung bình:** Lite 87,0%, Full 91,8%, Heavy 94,2%. Theo vùng: Full 89,2–94,0%. Hai người gán nhãn độc lập chỉ đạt PDJ 97,5%
    với nhau.
  - **Phạm vi model card tự nêu:** một người trong khung, cách camera không quá khoảng 4 m, thấy được đầu.
  - **Cách dùng ở đây:** số tự công bố, chưa có bên độc lập lặp lại. E1 tính thêm PDJ theo đúng định nghĩa này để đặt cạnh số Google,
    nhưng dữ liệu khác nhau nên chỉ so được về độ lớn.

## 5. Giới hạn của dữ liệu

- Video công khai không giống điều kiện thật của app: điện thoại đặt trong phòng tập, ánh sáng và khoảng cách thay đổi, người khác đi
  qua. Thí nghiệm E4 thêm nhiễu để ước lượng mức suy giảm, nhưng không thay được dữ liệu thật.
- Penn Action lấy từ video trên mạng, góc quay đa dạng. Chỉ khung có góc nhìn nghiêng mới đúng điều kiện app yêu cầu, nên kết quả được
  phân tầng theo góc nhìn.
- EC3D chỉ có 4 người tập và 3 bài, nên ngưỡng hiệu chỉnh từ EC3D được báo kèm khoảng tin cậy theo người tập.
- Penn Action chỉ cho phép dùng cho nghiên cứu, YOLOv8 theo giấy phép AGPL-3.0. Trọng số fine-tune từ Penn Action chỉ dùng cho mục
  đích học thuật của đồ án.
