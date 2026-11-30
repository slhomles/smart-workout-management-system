# AI Services Dockerfile (build context: ./ai-services, dùng cho docker-compose.yml dev)
# Bản production có kèm shared/constants/pose-rules.json nằm ở infrastructure/docker/Dockerfile.ai
FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# System dependencies cho OpenCV và giải mã video (Debian mới dùng libgl1 thay libgl1-mesa-glx)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libgl1 \
    libglib2.0-0 \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# Cài PyTorch bản CPU trước để giảm dung lượng image (~2 GB thay vì ~7 GB CUDA), sau đó cài API + YOLO + OpenCV
COPY requirements.txt requirements-ml.txt ./
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
        torch==2.4.0 torchvision==0.19.0 \
    && pip install --no-cache-dir -r requirements.txt \
        ultralytics==8.2.0 opencv-python-headless==4.10.0.84

# Application code
COPY . .

EXPOSE 8001

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
