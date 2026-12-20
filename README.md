# 🏋️ Smart Workout AI

> Ứng dụng Quản lý Tập luyện Thể hình (Gym) tích hợp AI hỗ trợ phân tích tư thế

[![CI Backend](https://github.com/slhomles/smart-workout-management-system/actions/workflows/ci-backend.yml/badge.svg)](https://github.com/slhomles/smart-workout-management-system/actions/workflows/ci-backend.yml)
[![CI Frontend](https://github.com/slhomles/smart-workout-management-system/actions/workflows/ci-frontend.yml/badge.svg)](https://github.com/slhomles/smart-workout-management-system/actions/workflows/ci-frontend.yml)
[![CI Admin Web](https://github.com/slhomles/smart-workout-management-system/actions/workflows/ci-admin-web.yml/badge.svg)](https://github.com/slhomles/smart-workout-management-system/actions/workflows/ci-admin-web.yml)
[![CI AI Services](https://github.com/slhomles/smart-workout-management-system/actions/workflows/ci-ai-services.yml/badge.svg)](https://github.com/slhomles/smart-workout-management-system/actions/workflows/ci-ai-services.yml)

## 📋 Mô Tả

Smart Workout AI là ứng dụng di động quản lý tập luyện thể hình toàn diện, đóng vai trò như một **"Huấn luyện viên cá nhân ảo"**. Hệ thống kết hợp giữa quản lý lịch trình tập luyện, theo dõi thể chất và ứng dụng thị giác máy tính cùng học máy để phân tích, hỗ trợ người dùng ngay trong lúc tập. Kèm theo là một website quản trị cho đội vận hành và biên tập nội dung.

## ✨ Tính Năng Chính

### 🤖 AI Core
| # | Tính năng | Mô tả | Công nghệ |
|---|-----------|-------|-----------|
| 1 | **Phân tích tư thế (Realtime)** | Camera điện thoại dựng khung xương ngay trên máy, cảnh báo sai form bằng chữ và giọng nói | MediaPipe Pose (on-device) + VisionCamera |
| 2 | **Đánh giá video chuyên sâu** | Tải video lên → worker AI phân tích → điểm, % đúng form, số rep | YOLOv8n-Pose (fine-tune) |
| 3 | **Đếm Rep/Set & Tempo** | Tự động đếm số lần lặp, đo nhịp vận động; app và worker dùng chung bảng ngưỡng `shared/constants/pose-rules.json` | Máy trạng thái (FSM) theo góc khớp |
| 4 | **Nhận diện thiết bị gym** | Chụp hoặc chọn ảnh máy tập → nhận diện → gợi ý bài tập | YOLOv8 Classification |
| 5 | **Dự đoán phục hồi cơ** | Dự đoán thời điểm từng nhóm cơ hồi phục, cá nhân hoá bằng hệ số `personal_factor` của từng người | Thuật toán tất định `heuristic-v2`, tham số có nguồn nghiên cứu |

### 📱 Quản Lý & Nghiệp Vụ
| # | Tính năng | Mô tả |
|---|-----------|-------|
| 6 | **Thư viện bài tập (Exercise Wiki)** | Tìm kiếm, lọc theo nhóm cơ/thiết bị, hướng dẫn kỹ thuật kèm ảnh/GIF, bài thay thế |
| 7 | **Kế hoạch tập (Workout Routine)** | Lập giáo án, xếp lịch, ghi buổi tập, tổng kết buổi, heatmap phục hồi cơ bắp |
| 8 | **Báo cáo & chỉ số cơ thể** | Cân nặng, BMI, BMR, TDEE, % mỡ, calo tiêu hao, báo cáo tuần, cảnh báo chững cân |
| 9 | **Nhật ký ảnh (Progress Gallery)** | Chụp/chọn ảnh tiến độ, tự đóng watermark, so sánh Before/After bằng thanh trượt |
| 10 | **Tài khoản** | Đăng ký, đăng nhập bằng email hoặc Google, quản lý thiết bị đăng nhập, mục tiêu, đơn vị đo |
| 11 | **Website quản trị** | Quản lý người dùng và phân quyền, danh mục bài tập, thống kê tổng quan, giám sát AI, nhật ký audit |

## 🏗️ Kiến Trúc Hệ Thống

```
  Mobile App (Expo)        Admin Web (React + Vite)
  + MediaPipe Pose                     │
          │                            │
          └──────────┬─────────────────┘
                     │ REST /api/v1
                     ▼
            ┌─────────────────┐   gọi đồng bộ (phục hồi, thiết bị)   ┌──────────────────┐
            │  Core Backend   │─────────────────────────────────────▶│   AI Services    │
            │    (FastAPI)    │◀─────────────────────────────────────│ + Video worker   │
            └────────┬────────┘   worker lấy job video, trả kết quả  └──────────────────┘
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
   PostgreSQL      Redis       AWS S3
```

Hàng đợi phân tích video là bảng `ai.video_analysis_jobs` trong PostgreSQL; worker lấy job qua `POST /api/v1/ai/video-jobs/claim` (chi tiết ở [06-ai-contracts.md](docs/architecture/06-ai-contracts.md)).

## 🛠️ Tech Stack

| Layer | Công nghệ |
|-------|-----------|
| **Mobile app** | React Native 0.88 + Expo SDK 58, expo-router, React Query, zustand |
| **Web quản trị** | React 19 + Vite, Ant Design, React Query, Recharts |
| **Backend** | FastAPI, SQLAlchemy 2 (async) + Alembic, JWT + refresh token xoay vòng, RBAC |
| **AI/ML** | Ultralytics YOLOv8 (Pose, Classification), MediaPipe, OpenCV, PyTorch (fine-tune) |
| **Database** | PostgreSQL 16 + Redis |
| **Storage** | AWS S3 |
| **DevOps** | Docker, GitHub Actions (CI, build APK/IPA, OTA update, deploy staging), Caddy |

## 📁 Cấu Trúc Dự Án

```
smart_workout/
├── frontend/          # Mobile app (React Native + Expo)
├── admin-web/         # Website quản trị (React + Vite)
├── backend/           # Core API (FastAPI)
├── ai-services/       # AI service + worker phân tích video (Python)
├── database/          # PostgreSQL: schemas, views, seeds, tools
├── data/              # Dữ liệu bài tập đã ghép và dịch, nhập bằng backend/scripts
├── datasets/          # Dữ liệu mẫu cho đánh giá AI (media không commit)
├── shared/            # Hằng số và hợp đồng dùng chung (luật tư thế, tham số phục hồi, eval)
├── docs/              # Tài liệu: kiến trúc, CSDL, spec module, nghiên cứu
├── infrastructure/    # Dockerfile staging, Caddy, script dựng VM
└── scripts/           # Agent flow tự động
```

## 🚀 Bắt Đầu

### Yêu Cầu
- Python 3.11+
- Node.js 22 (≥ 22.13, giống CI)
- Docker & Docker Compose
- PostgreSQL 16+
- Redis 7+

### Cài Đặt

```bash
# Clone repository
git clone https://github.com/slhomles/smart-workout-management-system.git
cd smart-workout-management-system

# Dựng PostgreSQL (schemas + views + seeds) và Redis bằng Docker
docker compose up -d postgres redis

# Chạy từng phần: xem backend/README.md, frontend/README.md,
# admin-web/README.md và ai-services/README.md
```

Nhóm phát triển dùng chung PostgreSQL và Redis trên VM `team-stack`; Docker Compose local dành cho lúc làm việc offline ([05-tooling-workflow.md](docs/architecture/05-tooling-workflow.md) §8.2).

## 📖 Tài Liệu

- Hướng dẫn cài đặt môi trường: [backend](backend/README.md) · [mobile app](frontend/README.md) · [web quản trị](admin-web/README.md) · [AI services](ai-services/README.md)
- [Kiến trúc tầng & quy trình làm việc](docs/architecture/05-tooling-workflow.md)
- [Quy ước API (response, lỗi, phân trang)](docs/architecture/Claude_api_respone.md) · Swagger UI khi chạy backend: http://localhost:8000/docs
- [Xác thực & phân quyền](docs/architecture/04-auth-strategy.md)
- [Hợp đồng AI services](docs/architecture/06-ai-contracts.md)
- [Thiết kế cơ sở dữ liệu](docs/database/design-overview.md)
- [Quy chuẩn code](docs/guides/coding-standards.md)
- [Hướng dẫn đóng góp](CONTRIBUTING.md)

## 👥 Nhóm Phát Triển

| Thành viên | Vai trò |
|-----------|---------|
| | |
