#!/usr/bin/env bash
# ==============================================================================
# Cài đặt một lần cho VM 2: smart-workout-staging (Ubuntu 24.04, e2-standard-4)
# Chạy bằng quyền root:
#   sudo bash setup-staging-vm.sh [TEAM_STACK_INTERNAL_IP]
# ==============================================================================
set -euo pipefail

TEAM_STACK_IP="${1:-}"

echo "==> 0. Đặt múi giờ hệ thống sang giờ Việt Nam (Asia/Ho_Chi_Minh)"
timedatectl set-timezone Asia/Ho_Chi_Minh

echo "==> 1. Cài công cụ hệ thống và Docker"
apt-get update
apt-get install -y --no-install-recommends \
  ca-certificates curl git gnupg jq netcat-openbsd openssl python3 python3-venv python3-pip

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi

# Giới hạn log container để tránh đầy ổ đĩa
cat > /etc/docker/daemon.json <<'JSON'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "20m",
    "max-file": "3"
  }
}
JSON
systemctl enable --now docker
systemctl restart docker

echo "==> 2. Cài Node.js 22 LTS và GitHub CLI (chuẩn bị cho Agent Flow ở Đợt 2/3)"
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1)" != "v22" ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v gh >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
    -o /etc/apt/keyrings/githubcli-archive-keyring.gpg
  chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
    > /etc/apt/sources.list.d/github-cli.list
  apt-get update
  apt-get install -y gh
fi

echo "==> 3. Tạo swap 4 GB làm đệm chống OOM"
if [[ ! -f /swapfile ]]; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> 4. Tạo user 'deploy' (Staging) và user 'flow' (Agent Flow)"
id -u deploy >/dev/null 2>&1 || useradd -m -s /bin/bash -G docker deploy
usermod -aG docker deploy
install -d -m 750 -o deploy -g deploy /opt/smart-workout
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh

id -u flow >/dev/null 2>&1 || useradd -m -s /bin/bash flow
install -d -m 750 -o flow -g flow /opt/agent-flow
for acc in claude-1 claude-2 gemini-1 gemini-2 gemini-3; do
  install -d -m 700 -o flow -g flow "/opt/agent-flow/accounts/${acc}"
done

echo "==> 5. Chỉ cho phép SSH bằng key (tắt đăng nhập bằng mật khẩu)"
cat > /etc/ssh/sshd_config.d/99-key-only.conf <<'SSH'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
SSH
systemctl reload ssh || systemctl reload sshd || true

echo "==> 5b. Bật unprivileged userns cho Antigravity CLI (agy --mode auto) trên Ubuntu 24.04"
if [[ -f /proc/sys/kernel/apparmor_restrict_unprivileged_userns ]]; then
  echo "kernel.apparmor_restrict_unprivileged_userns=0" > /etc/sysctl.d/99-agy-userns.conf
  sysctl -p /etc/sysctl.d/99-agy-userns.conf
fi

if [[ -n "$TEAM_STACK_IP" ]]; then
  echo "==> 6. Kiểm tra kết nối nội bộ VPC tới team-stack (${TEAM_STACK_IP})"
  nc -zv -w 3 "$TEAM_STACK_IP" 5432 || echo "CẢNH BÁO: chưa nối được Postgres :5432 (kiểm tra VPC firewall rule)"
  nc -zv -w 3 "$TEAM_STACK_IP" 6379 || echo "CẢNH BÁO: chưa nối được Redis :6379 (kiểm tra VPC firewall rule)"
fi

cat <<'NEXT'

========================================================================
CÀI ĐẶT NỀN VM 2 HOÀN TẤT. Việc cần làm tiếp (1 lần):
1. Thêm public key của GitHub Actions deploy key vào:
     /home/deploy/.ssh/authorized_keys   (chmod 600, chown deploy:deploy)
2. Đăng nhập GHCR dưới user deploy (PAT chỉ cần quyền read:packages):
     sudo -u deploy bash -c 'echo <PAT> | docker login ghcr.io -u slhomles --password-stdin'
3. Tạo file /opt/smart-workout/.env từ infrastructure/docker/.env.staging.example:
     sudo chmod 600 /opt/smart-workout/.env && sudo chown deploy:deploy /opt/smart-workout/.env
4. ĐỔI MẬT KHẨU tài khoản seed quản trị (admin@, editor@...) trên DB smart_workout_app
   khỏi Demo@123 trước khi mở public HTTPS!
5. Nếu smart_workout_app chưa có bảng alembic_version, đánh dấu baseline một lần:
     sudo -u deploy docker compose -f /opt/smart-workout/docker-compose.prod.yml \
       run --rm backend alembic stamp 0001_baseline
6. Cấu hình GitHub Variables (STAGING_APP_DOMAIN, STAGING_ADMIN_DOMAIN) và
   GitHub Secrets (STAGING_VM_HOST, STAGING_VM_USER=deploy, STAGING_VM_SSH_KEY)
   rồi chạy workflow "Deploy Staging" lần đầu.
========================================================================
NEXT
