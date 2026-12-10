from datetime import UTC, date, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.accomplishment_report import (
    AccomplishmentReport,
    AccomplishmentReportItem,
    AccomplishmentReportStatus,
)
from app.models.user import User, UserRole
from app.schemas.report_history import (
    ReportHistoryCreate,
    ReportHistoryListResponse,
    ReportHistorySummary,
    ReportHistoryUpdate,
)
from app.services.report_service import get_report_user


def _check_draft(report: AccomplishmentReport) -> None:
    """Ensure that only draft reports can be modified."""

    if report.status != AccomplishmentReportStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Finalized reports cannot be modified",
        )


def _commit(db: Session) -> None:
    """Commit changes and roll back failed transactions."""

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _replace_items(
    db: Session,
    report: AccomplishmentReport,
    accomplishments: list[str],
) -> None:
    """Replace report items while preserving their order."""

    report.items.clear()

    # Delete existing items before inserting new sort orders.
    db.flush()

    report.items.extend(
        AccomplishmentReportItem(
            description=description,
            sort_order=index,
        )
        for index, description in enumerate(accomplishments)
    )


def get_saved_report(
    db: Session,
    current_user: User,
    report_id: UUID,
    for_update: bool = False,
) -> AccomplishmentReport:
    """Retrieve a saved report with ownership validation."""

    statement = (
        select(AccomplishmentReport)
        .options(
            selectinload(AccomplishmentReport.items),
        )
        .where(AccomplishmentReport.id == report_id)
    )

    if current_user.role != UserRole.ADMIN:
        statement = statement.where(
            AccomplishmentReport.user_id == current_user.id
        )

    if for_update:
        statement = statement.with_for_update()

    report = db.scalar(statement)

    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Accomplishment report not found",
        )

    return report


def create_report(
    db: Session,
    current_user: User,
    payload: ReportHistoryCreate,
) -> AccomplishmentReport:
    """Create a new accomplishment report draft."""

    report_user = get_report_user(
        db,
        current_user,
        payload.user_id,
    )

    report = AccomplishmentReport(
        user_id=report_user.id,
        full_name=report_user.full_name,
        start_date=payload.start_date,
        end_date=payload.end_date,
        position=(
            payload.position
            if "position" in payload.model_fields_set
            else report_user.position
        ),
        office=(
            payload.office
            if "office" in payload.model_fields_set
            else report_user.office
        ),
        division=(
            payload.division
            if "division" in payload.model_fields_set
            else report_user.division
        ),
        approver_name=(
            payload.approver_name
            if "approver_name" in payload.model_fields_set
            else report_user.default_approver_name
        ),
        approver_position=(
            payload.approver_position
            if "approver_position" in payload.model_fields_set
            else report_user.default_approver_position
        ),
        submitted_date=payload.submitted_date,
        approved_date=payload.approved_date,
        status=AccomplishmentReportStatus.DRAFT,
    )

    report.items = [
        AccomplishmentReportItem(
            description=description,
            sort_order=index,
        )
        for index, description in enumerate(
            payload.accomplishments
        )
    ]

    db.add(report)
    _commit(db)
    db.refresh(report)

    return report


def list_reports(
    db: Session,
    current_user: User,
    report_status: AccomplishmentReportStatus | None = None,
    search: str | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    skip: int = 0,
    limit: int = 50,
) -> ReportHistoryListResponse:
    """Retrieve saved reports with filters and pagination."""

    if skip < 0 or not 1 <= limit <= 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid pagination parameters",
        )

    if start_date and end_date and end_date < start_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid reporting period",
        )

    conditions = []

    if current_user.role != UserRole.ADMIN:
        conditions.append(
            AccomplishmentReport.user_id == current_user.id
        )

    if search and search.strip():
        keyword = f"%{search.strip()}%"

        conditions.append(
            or_(
                AccomplishmentReport.full_name.ilike(keyword),
                AccomplishmentReport.position.ilike(keyword),
                AccomplishmentReport.office.ilike(keyword),
                AccomplishmentReport.division.ilike(keyword),
            )
        )

    # Include reports overlapping the selected period.
    if start_date:
        conditions.append(
            AccomplishmentReport.end_date >= start_date
        )

    if end_date:
        conditions.append(
            AccomplishmentReport.start_date <= end_date
        )

    total_drafts = db.scalar(
        select(func.count())
        .select_from(AccomplishmentReport)
        .where(
            *conditions,
            AccomplishmentReport.status
            == AccomplishmentReportStatus.DRAFT,
        )
    ) or 0

    total_finalized = db.scalar(
        select(func.count())
        .select_from(AccomplishmentReport)
        .where(
            *conditions,
            AccomplishmentReport.status
            == AccomplishmentReportStatus.FINALIZED,
        )
    ) or 0

    if report_status is not None:
        conditions.append(
            AccomplishmentReport.status == report_status
        )

    total = db.scalar(
        select(func.count())
        .select_from(AccomplishmentReport)
        .where(*conditions)
    ) or 0

    item_count = (
        select(func.count(AccomplishmentReportItem.id))
        .where(
            AccomplishmentReportItem.report_id
            == AccomplishmentReport.id
        )
        .correlate(AccomplishmentReport)
        .scalar_subquery()
    )

    statement = (
        select(
            AccomplishmentReport,
            item_count.label("total_accomplishments"),
        )
        .where(*conditions)
        .order_by(
            AccomplishmentReport.created_at.desc(),
            AccomplishmentReport.id.desc(),
        )
        .offset(skip)
        .limit(limit)
    )

    rows = db.execute(statement).all()

    reports = [
        ReportHistorySummary(
            id=report.id,
            user_id=report.user_id,
            full_name=report.full_name,
            start_date=report.start_date,
            end_date=report.end_date,
            status=report.status,
            total_accomplishments=count,
            created_at=report.created_at,
            updated_at=report.updated_at,
            finalized_at=report.finalized_at,
        )
        for report, count in rows
    ]

    return ReportHistoryListResponse(
        total=total,
        total_drafts=total_drafts,
        total_finalized=total_finalized,
        reports=reports,
    )


def update_report(
    db: Session,
    current_user: User,
    report_id: UUID,
    payload: ReportHistoryUpdate,
) -> AccomplishmentReport:
    """Update an existing draft report."""

    report = get_saved_report(
        db,
        current_user,
        report_id,
        for_update=True,
    )

    _check_draft(report)

    report.start_date = payload.start_date
    report.end_date = payload.end_date
    report.position = payload.position
    report.office = payload.office
    report.division = payload.division
    report.approver_name = payload.approver_name
    report.approver_position = payload.approver_position
    report.submitted_date = payload.submitted_date
    report.approved_date = payload.approved_date
    report.updated_at = datetime.now(UTC)

    try:
        _replace_items(
            db,
            report,
            payload.accomplishments,
        )
        _commit(db)
    except Exception:
        db.rollback()
        raise

    db.refresh(report)

    return report


def finalize_report(
    db: Session,
    current_user: User,
    report_id: UUID,
) -> AccomplishmentReport:
    """Finalize and lock an accomplishment report."""

    report = get_saved_report(
        db,
        current_user,
        report_id,
        for_update=True,
    )

    _check_draft(report)

    if not report.position or not report.position.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Employee position is required",
        )

    if not report.office or not report.office.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Employee office is required",
        )

    if not report.items:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one accomplishment is required",
        )

    now = datetime.now(UTC)

    report.status = AccomplishmentReportStatus.FINALIZED
    report.finalized_at = now
    report.updated_at = now

    _commit(db)
    db.refresh(report)

    return report


def duplicate_report(
    db: Session,
    current_user: User,
    report_id: UUID,
) -> AccomplishmentReport:
    """Create a new draft from an existing saved report."""

    source = get_saved_report(
        db,
        current_user,
        report_id,
        for_update=True,
    )

    report = AccomplishmentReport(
        user_id=source.user_id,
        full_name=source.full_name,
        start_date=source.start_date,
        end_date=source.end_date,
        position=source.position,
        office=source.office,
        division=source.division,
        approver_name=source.approver_name,
        approver_position=source.approver_position,
        submitted_date=None,
        approved_date=None,
        status=AccomplishmentReportStatus.DRAFT,
        finalized_at=None,
    )

    report.items = [
        AccomplishmentReportItem(
            description=item.description,
            sort_order=index,
        )
        for index, item in enumerate(source.items)
    ]

    db.add(report)
    _commit(db)
    db.refresh(report)

    return report


def delete_report(
    db: Session,
    current_user: User,
    report_id: UUID,
) -> None:
    """Delete a draft report and its accomplishments."""

    report = get_saved_report(
        db,
        current_user,
        report_id,
        for_update=True,
    )

    _check_draft(report)

    db.delete(report)
    _commit(db)