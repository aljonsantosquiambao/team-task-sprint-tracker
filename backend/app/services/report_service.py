from datetime import UTC, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.models.task import Task, TaskStatus
from app.models.user import User, UserRole
from app.schemas.report import (
    AccomplishmentItem,
    AccomplishmentReportRequest,
    AccomplishmentReportResponse,
)

PHILIPPINE_TIMEZONE = ZoneInfo("Asia/Manila")


def get_report_user(
    db: Session,
    current_user: User,
    user_id: UUID | None = None,
) -> User:
    """Validate employee selection and report permissions."""

    target_user_id = user_id or current_user.id

    if (
        current_user.role != UserRole.ADMIN
        and target_user_id != current_user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only generate your own accomplishment report",
        )

    report_user = db.get(User, target_user_id)

    if report_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )

    return report_user


def get_accomplishment_report(
    db: Session,
    request: AccomplishmentReportRequest,
    current_user: User,
) -> AccomplishmentReportResponse:
    """Retrieve completed tasks and their descriptions."""

    report_user = get_report_user(
        db=db,
        current_user=current_user,
        user_id=request.user_id,
    )

    # Convert Philippine reporting dates to UTC.
    start_datetime = datetime.combine(
        request.start_date,
        time.min,
        tzinfo=PHILIPPINE_TIMEZONE,
    ).astimezone(UTC)

    end_datetime = datetime.combine(
        request.end_date + timedelta(days=1),
        time.min,
        tzinfo=PHILIPPINE_TIMEZONE,
    ).astimezone(UTC)

    # Retrieve completed tasks belonging to the employee.
    query = (
        select(Task)
        .where(
            Task.status == TaskStatus.COMPLETED,
            Task.completed_at.is_not(None),
            Task.completed_at >= start_datetime,
            Task.completed_at < end_datetime,
            or_(
                Task.assignee_id == report_user.id,
                and_(
                    Task.assignee_id.is_(None),
                    Task.created_by == report_user.id,
                ),
            ),
        )
        .order_by(
            Task.completed_at.asc(),
            Task.id.asc(),
        )
    )

    tasks = db.scalars(query).all()

    # Include individual task descriptions while preserving
    # the legacy description field for backward compatibility.
    accomplishments = [
        AccomplishmentItem(
            task_id=task.id,
            title=task.title,
            description=task.description,
            descriptions=[
                item.description
                for item in task.descriptions
            ],
            completed_at=task.completed_at,
        )
        for task in tasks
        if task.completed_at is not None
    ]

    return AccomplishmentReportResponse(
        user_id=report_user.id,
        full_name=report_user.full_name,
        position=report_user.position,
        office=report_user.office,
        division=report_user.division,
        default_approver_name=report_user.default_approver_name,
        default_approver_position=report_user.default_approver_position,
        start_date=request.start_date,
        end_date=request.end_date,
        total_accomplishments=len(accomplishments),
        accomplishments=accomplishments,
    )
