"""
API v1 Router - Tổng hợp tất cả routers.
Mỗi module chỉ thêm đúng 1 dòng include_router, theo thứ tự bảng chữ cái (doc 05 §9.4).
"""

from fastapi import APIRouter

from app.api.v1.endpoints import (
    audit_logs,
    auth,
    body,
    catalog,
    catalog_refs_admin,
    dashboard,
    equipment_scans,
    exercise_admin,
    gallery,
    health,
    media,
    pose_analyses,
    reports,
    users,
    video_job_worker,
    video_jobs,
    workout_routine,
    workout_sessions,
)

api_v1_router = APIRouter()

api_v1_router.include_router(audit_logs.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(body.router)
api_v1_router.include_router(catalog.router)
api_v1_router.include_router(catalog_refs_admin.router)
api_v1_router.include_router(dashboard.router)
api_v1_router.include_router(equipment_scans.router)
api_v1_router.include_router(exercise_admin.router)
api_v1_router.include_router(gallery.router)
api_v1_router.include_router(health.router)
api_v1_router.include_router(media.router)
api_v1_router.include_router(pose_analyses.router)
api_v1_router.include_router(reports.router)
api_v1_router.include_router(users.router)
api_v1_router.include_router(video_job_worker.router)
api_v1_router.include_router(video_jobs.router)
api_v1_router.include_router(workout_routine.router)
api_v1_router.include_router(workout_sessions.router)
