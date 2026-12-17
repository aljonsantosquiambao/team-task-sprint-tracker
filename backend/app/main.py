
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.dashboard import router as dashboard_router
from app.api.report_history import router as report_history_router
from app.api.reports import router as reports_router
from app.api.task_attachments import router as task_attachments_router
from app.api.tasks import router as tasks_router
from app.api.users import router as users_router
from app.core.config import settings
from app.middleware.request_size_limit import (
    RequestSizeLimitMiddleware,
)

app = FastAPI(
    title="Team Task & Sprint Tracker API",
    description="REST API for managing team tasks and sprints.",
    version="1.0.0",
)

# Protect attachment upload requests.
app.add_middleware(
    RequestSizeLimitMiddleware,
    max_request_size=settings.attachment_max_request_size,
)

# Allow the Next.js frontend to communicate with FastAPI.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Authentication endpoints
app.include_router(
    auth_router,
    prefix="/api/v1/auth",
    tags=["Authentication"],
)

# Task management endpoints
app.include_router(
    tasks_router,
    prefix="/api/v1/tasks",
    tags=["Tasks"],
)

# Task attachment endpoints
app.include_router(
    task_attachments_router,
    prefix="/api/v1/tasks",
    tags=["Task Attachments"],
)

# Dashboard endpoints
app.include_router(
    dashboard_router,
    prefix="/api/v1/dashboard",
    tags=["Dashboard"],
)

# User management endpoints
app.include_router(
    users_router,
    prefix="/api/v1/users",
    tags=["Users"],
)

# Accomplishment Report endpoints
app.include_router(
    reports_router,
    prefix="/api/v1/reports",
    tags=["Reports"],
)

# Report History endpoints
app.include_router(
    report_history_router,
    prefix="/api/v1/reports/history",
    tags=["Report History"],
)


@app.get("/")
def root():
    return {
        "success": True,
        "message": "Team Task & Sprint Tracker API is running!",
        "data": {
            "application": "Team Task & Sprint Tracker",
            "version": "1.0.0",
        },
    }


@app.get("/api/v1/health")
def health_check():
    return {
        "success": True,
        "message": "API is healthy",
        "data": {
            "status": "UP",
        },
    }
