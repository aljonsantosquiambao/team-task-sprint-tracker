from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.task import Task, TaskPriority, TaskStatus
from app.models.task_attachment import TaskAttachment
from app.models.task_description import TaskDescription
from app.models.user import User, UserRole


def validate_assignee(db: Session, assignee_id: UUID | None):
    """Ensure the assigned user exists and is active."""

    if assignee_id is None:
        return None

    assignee = db.get(User, assignee_id)

    if assignee is None or not assignee.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignee not found or inactive",
        )

    return assignee


def extract_descriptions(
    task_data: dict,
) -> list[str] | None:
    """Extract new or legacy description values."""

    if "descriptions" in task_data:
        descriptions = task_data.pop("descriptions")

        if descriptions is not None:
            task_data.pop("description", None)
            return list(descriptions)

    if "description" in task_data:
        description = task_data.pop("description")

        if description is None:
            return []

        return [description]

    # No description changes requested.
    return None


def synchronize_descriptions(
    db: Session,
    task: Task,
    descriptions: list[str],
    *,
    existing_task: bool = False,
) -> None:
    """Synchronize ordered descriptions and the legacy field."""

    if existing_task:
        # Delete existing entries before reusing sort positions.
        task.descriptions.clear()
        db.flush()

    task.descriptions.extend(
        TaskDescription(
            description=description,
            sort_order=index,
        )
        for index, description in enumerate(descriptions)
    )

    # Maintain compatibility with existing API clients.
    task.description = (
        "\n".join(descriptions)
        if descriptions
        else None
    )

    task.updated_at = datetime.now(UTC)


def create_task(
    db: Session,
    task_data: dict,
    current_user: User,
) -> Task:
    """Create a task with optional multiple descriptions."""

    task_data = dict(task_data)

    assignee_id = task_data.get("assignee_id")

    is_admin = current_user.role == UserRole.ADMIN

    # Members may create unassigned or self-assigned tasks.
    if (
        not is_admin
        and assignee_id is not None
        and assignee_id != current_user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Members can only assign tasks to themselves",
        )

    validate_assignee(db, assignee_id)

    descriptions = extract_descriptions(task_data)

    new_task = Task(
        **task_data,
        created_by=current_user.id,
    )

    # Record completion date when created as COMPLETED.
    if new_task.status == TaskStatus.COMPLETED:
        new_task.completed_at = datetime.now(UTC)

    try:
        if descriptions is not None:
            synchronize_descriptions(
                db,
                new_task,
                descriptions,
            )

        db.add(new_task)
        db.commit()

    except Exception:
        db.rollback()
        raise

    db.refresh(new_task)

    return new_task


def get_task(
    db: Session,
    task_id: UUID,
    current_user: User | None = None,
    *,
    for_update: bool = False,
) -> Task:
    """Retrieve a task with visibility checks."""

    if for_update:
        task = db.scalar(
            select(Task)
            .where(Task.id == task_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    else:
        task = db.get(Task, task_id)

    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )

    if (
        current_user
        and current_user.role != UserRole.ADMIN
        and task.created_by != current_user.id
        and task.assignee_id != current_user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this task",
        )

    return task


def list_tasks(
    db: Session,
    current_user: User,
    page: int = 1,
    limit: int = 10,
    task_status: TaskStatus | None = None,
    priority: TaskPriority | None = None,
    assignee_id: UUID | None = None,
    search: str | None = None,
):
    """Retrieve visible, filtered, and paginated tasks."""

    query = select(Task)

    if current_user.role != UserRole.ADMIN:
        query = query.where(
            or_(
                Task.created_by == current_user.id,
                Task.assignee_id == current_user.id,
            )
        )

    if task_status is not None:
        query = query.where(Task.status == task_status)

    if priority is not None:
        query = query.where(Task.priority == priority)

    if assignee_id is not None:
        query = query.where(Task.assignee_id == assignee_id)

    if search:
        query = query.where(
            Task.title.ilike(f"%{search}%")
        )

    total = db.scalar(
        select(func.count()).select_from(query.subquery())
    )

    tasks = db.scalars(
        query.order_by(Task.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    ).all()

    return tasks, total or 0


def update_task(
    db: Session,
    task_id: UUID,
    update_data: dict,
    current_user: User,
) -> Task:
    """Update a task and synchronize its descriptions."""

    update_data = dict(update_data)

    try:
        # Serialize concurrent updates to the same task.
        task = get_task(
            db,
            task_id,
            current_user,
            for_update=True,
        )

        is_admin = current_user.role == UserRole.ADMIN

        # Enforce member assignment permissions.
        if not is_admin and "assignee_id" in update_data:
            requested_assignee_id = update_data["assignee_id"]

            if requested_assignee_id == task.assignee_id:
                # No assignment change requested.
                update_data.pop("assignee_id")

            else:
                is_creator = task.created_by == current_user.id

                # Members can assign their own unassigned tasks
                # to themselves.
                can_self_assign = (
                    is_creator
                    and task.assignee_id is None
                    and requested_assignee_id == current_user.id
                )

                # Members can unassign their own self-assigned tasks.
                can_self_unassign = (
                    is_creator
                    and task.assignee_id == current_user.id
                    and requested_assignee_id is None
                )

                if not (can_self_assign or can_self_unassign):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail=(
                            "Members can only change assignments "
                            "on their own unassigned or self-assigned tasks"
                        ),
                    )

        protected_non_nullable_fields = {
            "title",
            "status",
            "priority",
        }

        for field in protected_non_nullable_fields:
            if field in update_data and update_data[field] is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"{field} cannot be null",
                )

        # Validate both administrator and member assignments.
        if "assignee_id" in update_data:
            validate_assignee(
                db,
                update_data["assignee_id"],
            )

        descriptions = extract_descriptions(update_data)

        # Capture the previous status before updating.
        previous_status = task.status

        for field, value in update_data.items():
            setattr(task, field, value)

        if descriptions is not None:
            current_descriptions = [
                item.description
                for item in task.descriptions
            ]

            if current_descriptions != descriptions:
                synchronize_descriptions(
                    db,
                    task,
                    descriptions,
                    existing_task=True,
                )

        # Record the actual completion timestamp.
        if (
            previous_status != TaskStatus.COMPLETED
            and task.status == TaskStatus.COMPLETED
        ):
            task.completed_at = datetime.now(UTC)

        # Clear completion timestamp when a task is reopened.
        elif (
            previous_status == TaskStatus.COMPLETED
            and task.status != TaskStatus.COMPLETED
        ):
            task.completed_at = None

        db.commit()

    except Exception:
        db.rollback()
        raise

    db.refresh(task)

    return task


def delete_task(
    db: Session,
    task_id: UUID,
) -> None:
    """Delete a task without leaving orphaned attachments."""

    try:
        task = get_task(
            db,
            task_id,
            for_update=True,
        )

        attachment_count = db.scalar(
            select(func.count())
            .select_from(TaskAttachment)
            .where(TaskAttachment.task_id == task_id)
        ) or 0

        if attachment_count > 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "This task contains attachments. "
                    "Delete its attachments before deleting the task."
                ),
            )

        db.delete(task)
        db.commit()

    except Exception:
        db.rollback()
        raise