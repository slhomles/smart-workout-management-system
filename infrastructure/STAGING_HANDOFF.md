# Bàn giao ngữ cảnh: Deploy Staging VM + Agent Flow đa tài khoản (Máy A → Máy B)

> **Dùng trên máy B:** mở cuộc trò chuyện mới trên Antigravity và nhắn:
> `"Đọc infrastructure/STAGING_HANDOFF.md và tiếp tục hướng dẫn dựng VM 2 từ bước đang dở."`
> File này **không chứa** bất kỳ mật khẩu, token hay private key nào. (Có thể xoá hoặc rút gọn thành `infrastructure/README.md` trước khi merge vào `main`.)

---

## 1. Bối cảnh & quyết định kiến trúc đã chốt

- **Repo hiện tại:** `smart-workout-management-system`, nhánh đang làm việc: `ci/add-staging-vm-deploy` (tạo từ `main` commit `a474ae8`, PR #62).
- **Tiến độ module dự án (`scripts/agent-flow/modules.json`):** 40 module tổng cộng — **28 đã xong**, còn **12 module Admin** (`be-audit-log`, `admin-core`, `be-admin-*`, `admin-*`) đang được agent-flow chạy.
- **Mô hình hạ tầng 2 VM trên GCP (Project `project-62c42225-b6bf-4b35-b70`, Region `asia-southeast1`, Zone `asia-southeast1-a`, VPC `default`):**
  - **VM 1 — `team-stack`** (sẵn có, `e2-standard-2`, Internal IP **`10.148.0.2`**, chỉ nội bộ VPC + Tailscale):
    - Tầng dữ liệu trung tâm: PostgreSQL 18 (`smart_workout_app` cho staging/app, `smart_workout_db` cho pytest/agent-flow), Redis 7.4 (`REDIS_DB=1` cho staging, `REDIS_DB=0` cho test/agent-flow), MariaDB.
    - VPC `default` đã có sẵn `default-allow-internal` → VM 2 nối thẳng `10.148.0.2:5432` và `10.148.0.2:6379` nội bộ (< 1 ms, không mở DB ra Internet).
  - **VM 2 — `smart-workout-staging`** (**ĐÃ TẠO**, `e2-standard-4` 4 vCPU / 16 GB RAM, 100 GB Balanced SSD, Ubuntu 24.04 LTS):
    - **Static External IP:** **`136.110.52.207`** (`smart-workout-staging-ip`).
    - **Firewall:** Đã tạo rule `allow-smart-workout-web` (`tcp:80,tcp:443,udp:443` từ `0.0.0.0/0` **chỉ** cho tag `smart-workout-web` của VM 2; `team-stack` vẫn đóng kín 100%).
    - **2 tên miền public HTTPS (`sslip.io` + Caddy tự cấp Let's Encrypt):**
      - App Web: `https://app.136-110-52-207.sslip.io` (Swagger: `/docs`)
      - Admin Web: `https://admin.136-110-52-207.sslip.io`
    - **Tách 2 user Linux trên VM 2:**
      - `deploy` (`/opt/smart-workout`, nhóm `docker`): chạy Docker Staging (`backend`, `ai-services`, `video-worker`, `web` Caddy), nối `smart_workout_app` + Redis DB `1` + AWS S3.
      - `flow` (`/opt/agent-flow`): chạy Agent Flow 24/7 (`bot.py` + `run_flow.py`), nối `smart_workout_db` + Redis DB `0` + Local storage.

---

## 2. Trạng thái hiện tại — Đã xong & Đang dừng ở đâu

### Đã hoàn thành trên máy A
- [x] **Code Đợt 1 (trên nhánh `ci/add-staging-vm-deploy`):**
  - Bản dự phòng web cho camera native: `frontend/src/screens/ai-trainer/camera/index.web.ts`, `frontend/src/screens/ai-trainer/CameraStage.tsx`, `frontend/__tests__/fe-ai-trainer-camera-web.test.tsx`.
  - Docker & Gateway: `.dockerignore`, `backend/Dockerfile` (`fonts-dejavu-core`), `ai-services/Dockerfile` (`libgl1` + PyTorch CPU), `infrastructure/docker/Dockerfile.ai` (kèm `/shared/constants/pose-rules.json`), `infrastructure/docker/Dockerfile.web` (`node:22-bookworm-slim` + `caddy:2.8-alpine`), `infrastructure/caddy/Caddyfile`, `docker-compose.prod.yml`, `infrastructure/docker/.env.staging.example`.
  - Script cài VM: `infrastructure/scripts/setup-staging-vm.sh`.
  - Auto-deploy workflow: `.github/workflows/deploy-staging.yml` (path-filtered `dorny/paths-filter`, Buildx cache, GHCR, SSH deploy + `alembic upgrade head` + prune image > 72h + health check).
- [x] **GCP & VM 2:**
  - Tạo Static IP `136.110.52.207`, Firewall `allow-smart-workout-web`, VM `smart-workout-staging` (`e2-standard-4`, 100 GB, `asia-southeast1-a`).
  - Đã `gcloud compute scp` và chạy xong `sudo bash ~/setup-staging-vm.sh 10.148.0.2` (cài Docker, Node 22, `gh`, Python venv, 4 GB swap, user `deploy` & `flow`, 5 thư mục tài khoản AI, tắt SSH mật khẩu).

### Đang dừng ở đây — 6 mục cấu hình 1 lần trên VM 2 & GitHub (tiếp tục trên máy B)
1. **[ ] Mục 1 — SSH deploy key cho GitHub Actions:**
   - Kiểm tra xem đã làm trên máy A chưa; nếu chưa thì chạy từ máy B:
     - `ssh-keygen -t ed25519 -N "" -f ~/.ssh/smart_workout_deploy -C "github-actions-smart-workout"`
     - Chép public key vào `/home/deploy/.ssh/authorized_keys` trên VM 2 (`chown deploy:deploy`, `chmod 600`).
     - Test: `ssh -i ~/.ssh/smart_workout_deploy deploy@136.110.52.207 "whoami && docker ps && nc -zv -w 3 10.148.0.2 5432 && nc -zv -w 3 10.148.0.2 6379"`.
2. **[ ] Mục 2 — Đăng nhập GHCR cho user `deploy` trên VM 2:**
   - Tạo GitHub **Classic PAT** chỉ tick quyền `read:packages`.
   - Chạy `docker login ghcr.io -u slhomles --password-stdin` dưới user `deploy` trên VM 2.
3. **[ ] Mục 3 — Tạo `/opt/smart-workout/.env` trên VM 2:**
   - Từ `~/ .env.staging.example` (đã chép sẵn vào `~` trên VM 2), điền:
     - `APP_DOMAIN=app.136-110-52-207.sslip.io`
     - `ADMIN_DOMAIN=admin.136-110-52-207.sslip.io`
     - `CORS_ORIGINS=["https://app.136-110-52-207.sslip.io","https://admin.136-110-52-207.sslip.io"]`
     - `POSTGRES_HOST=10.148.0.2`, `POSTGRES_DB=smart_workout_app`, `REDIS_HOST=10.148.0.2`, `REDIS_DB=1`
     - `JWT_SECRET_KEY` & `AI_WORKER_TOKEN`: mỗi chuỗi sinh bằng `openssl rand -hex 32`
     - Thông tin `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET`, `AWS_S3_REGION` của `smart_workout_app`
   - Đặt quyền `chown deploy:deploy` & `chmod 600`.
4. **[ ] Mục 4 — Đổi mật khẩu tài khoản seed quản trị trên `smart_workout_app` (BẮT BUỘC trước khi mở public HTTPS):**
   - Đổi mật khẩu `admin@smartworkout.local`, `editor@smartworkout.local` (và mọi tài khoản có quyền quản trị) khỏi `Demo@123` trong DB **`smart_workout_app`** (không đụng `smart_workout_db` dùng cho test).
5. **[ ] Mục 5 — Kiểm tra & `alembic stamp 0001_baseline` (nếu `smart_workout_app` chưa có bảng `alembic_version`):**
   - Kiểm tra bảng `alembic_version` trên `smart_workout_app`; nếu chưa có thì chạy `alembic stamp 0001_baseline` 1 lần trước lần `alembic upgrade head` đầu tiên để áp `0002_audit_logs`.
6. **[ ] Mục 6 — Khai báo GitHub Variables/Secrets & chạy deploy lần đầu:**
   - Repo Settings → Secrets and variables → Actions:
     - **Variables:** `STAGING_APP_DOMAIN=app.136-110-52-207.sslip.io`, `STAGING_ADMIN_DOMAIN=admin.136-110-52-207.sslip.io`
     - **Secrets:** `STAGING_VM_HOST=136.110.52.207`, `STAGING_VM_USER=deploy`, `STAGING_VM_SSH_KEY=<nội dung ~/.ssh/smart_workout_deploy>`
   - Mở PR cho nhánh `ci/add-staging-vm-deploy` → xác nhận `CI Frontend` xanh → merge `main` (hoặc chạy tay `Deploy Staging` với `deploy_all=true`) → kiểm tra 2 link HTTPS hoạt động.

---

## 3. Kế hoạch tiếp theo — Đợt 2 & Đợt 3 (chưa code)

### Đợt 2: Nâng cấp `scripts/agent-flow/` hỗ trợ 2 Claude + 3 Gemini CLI OAuth
- **Quyết định đã chốt của chủ dự án:**
  - **2 tài khoản Claude** (`claude-1`, `claude-2`): cô lập qua `CLAUDE_CONFIG_DIR=/opt/agent-flow/accounts/claude-{1,2}`.
  - **3 tài khoản Gemini** (`gemini-1`, `gemini-2`, `gemini-3`): **CHỈ dùng Gemini CLI OAuth** (`@google/gemini-cli`), **KHÔNG dùng API key** (do giới hạn 10 USD/tháng); cô lập qua `HOME=/opt/agent-flow/accounts/gemini-{1,2,3}`.
  - **Phân vai mặc định + Fallback chéo tự động:**
    - `spec-writer`, `orchestrator`, `integrator`: Primary = **Claude** (`claude-1..2`), Fallback = **Gemini** (`gemini-1..3`).
    - `implementer`: Primary = **Gemini** (`gemini-1..3`), Fallback = **Claude** (`claude-1..2`).
    - Khi hết toàn bộ tài khoản ở Primary (rate limit / quota) → tự chuyển sang Fallback ngay trong cùng iteration; khi Primary hết cooldown hồi token → tự quay lại Primary; chỉ ngủ chờ khi cả 5 tài khoản cùng đang cooldown.
  - **Cơ chế kỹ thuật cần làm:**
    - Tách lượt gọi `orchestrator → implementer` khỏi `Agent` tool nội bộ của Claude Code sang runner-driven handoff qua `STATE_DIR/dispatch.md` trong `run_flow.py` + `.claude/agents/orchestrator.md` & `implementer.md`.
    - Tạo `scripts/agent-flow/provider_pool.py` (trạng thái ở `<flow_root>/pool-state.json`) + adapter gọi `claude` CLI và `gemini` CLI (có lớp chặn lệnh nguy hiểm cho Gemini tương đương `flow-settings.json`, đọc system prompt từ `.claude/agents/<role>.md`).
    - Thêm lệnh Telegram `/pool` (và `/pool enable|disable <id>`) trong `scripts/agent-flow/bot.py`.
    - Viết bộ unit test đầy đủ cho `provider_pool.py` (xoay vòng, fallback chéo, tự hồi phục primary, ngủ chờ khi cả 5 cùng cooldown).

### Đợt 3: Chuyển Agent Flow lên chạy 24/7 trên VM 2
- Cài `claude` CLI và `@google/gemini-cli`, clone repo + tạo venv `backend` & `ai-services` dưới user `flow` tại `/opt/agent-flow/`.
- Đăng nhập 2 tài khoản Claude và 3 tài khoản Gemini OAuth vào `/opt/agent-flow/accounts/`.
- Chạy `run_flow.py --smoke` cho từng tài khoản, rồi bật `systemd` `agent-flow-bot.service` (nhớ tắt bot ở máy cá nhân cũ của thành viên để tránh 2 bot cùng poll 1 token Telegram).
