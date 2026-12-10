from datetime import date
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    status,
)
from fastapi.responses import Response
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.accomplishment_report import (
    AccomplishmentReportStatus,
)
from app.models.user import User
from app.schemas.report import (
    AccomplishmentReportExportRequest,
)
from app.schemas.report_history import (
    ReportHistoryCreate,
    ReportHistoryResponse,
    ReportHistoryUpdate,
)
from app.services.pdf_service import generate_accomplishment_pdf
from app.services.report_history_service import (
    create_report,
    delete_report,
    duplicate_report,
    finalize_report,
    get_saved_report,
    list_reports,
    update_report,
)

router = APIRouter()


def _report_response(report, message: str):
    return {
        "success": True,
        "message": message,
        "data": ReportHistoryResponse.model_validate(
            report
        ).model_dump(mode="json"),
    }


# --------------------------------------------------
# Create draft
# --------------------------------------------------

@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
)
def create_history_report(
    payload: ReportHistoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = create_report(
        db=db,
        current_user=current_user,
        payload=payload,
    )

    return _report_response(
        report,
        "Accomplishment report draft created successfully",
    )


# --------------------------------------------------
# List saved reports
# --------------------------------------------------

@router.get("")
def get_report_history(
    report_status: AccomplishmentReportStatus | None = Query(
        default=None,
        alias="status",
    ),
    search: str | None = Query(
        default=None,
        max_length=150,
    ),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = list_reports(
        db=db,
        current_user=current_user,
        report_status=report_status,
        search=search,
        start_date=start_date,
        end_date=end_date,
        skip=skip,
        limit=limit,
    )

    return {
        "success": True,
        "message": "Report history retrieved successfully",
        "data": result.model_dump(mode="json"),
    }


# --------------------------------------------------
# View saved report
# --------------------------------------------------

@router.get("/{report_id}")
def get_history_report(
    report_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = get_saved_report(
        db=db,
        current_user=current_user,
        report_id=report_id,
    )

    return _report_response(
        report,
        "Accomplishment report retrieved successfully",
    )


# --------------------------------------------------
# Update draft
# --------------------------------------------------

@router.put("/{report_id}")
def update_history_report(
    report_id: UUID,
    payload: ReportHistoryUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = update_report(
        db=db,
        current_user=current_user,
        report_id=report_id,
        payload=payload,
    )

    return _report_response(
        report,
        "Accomplishment report updated successfully",
    )


# --------------------------------------------------
# Finalize report
# --------------------------------------------------

@router.post("/{report_id}/finalize")
def finalize_history_report(
    report_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = finalize_report(
        db=db,
        current_user=current_user,
        report_id=report_id,
    )

    return _report_response(
        report,
        "Accomplishment report finalized successfully",
    )


# --------------------------------------------------
# Duplicate report
# --------------------------------------------------

@router.post(
    "/{report_id}/duplicate",
    status_code=status.HTTP_201_CREATED,
)
def duplicate_history_report(
    report_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = duplicate_report(
        db=db,
        current_user=current_user,
        report_id=report_id,
    )

    return _report_response(
        report,
        "Accomplishment report duplicated successfully",
    )


# --------------------------------------------------
# Export saved report to PDF
# --------------------------------------------------

@router.get(
    "/{report_id}/export",
    response_class=Response,
    responses={
        200: {
            "content": {
                "application/pdf": {}
            },
            "description": "Saved accomplishment report PDF",
        }
    },
)
def export_history_report(
    report_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = get_saved_report(
        db=db,
        current_user=current_user,
        report_id=report_id,
    )

    if not report.position or not report.position.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Employee position is required for PDF export",
        )

    if not report.office or not report.office.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Employee office is required for PDF export",
        )

    if not report.items:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one accomplishment is required",
        )

    # Use the saved snapshot, not the current user profile.
    try:
        payload = AccomplishmentReportExportRequest(
            user_id=report.user_id,
            full_name=report.full_name,
            position=report.position,
            office=report.office,
            start_date=report.start_date,
            end_date=report.end_date,
            accomplishments=[
                item.description
                for item in sorted(
                    report.items,
                    key=lambda item: item.sort_order,
                )
            ],
            submitted_date=report.submitted_date,
            approver_name=report.approver_name,
            approver_position=report.approver_position,
            approved_date=report.approved_date,
        )
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Saved report contains invalid export data",
        ) from exc

    pdf_bytes = generate_accomplishment_pdf(payload)

    filename = (
        f"Accomplishment_Report_"
        f"{report.start_date.isoformat()}_"
        f"{report.end_date.isoformat()}_"
        f"{report.id}.pdf"
    )

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="{filename}"'
            ),
            "Cache-Control": "no-store",
            "Access-Control-Expose-Headers": (
                "Content-Disposition"
            ),
        },
    )


# --------------------------------------------------
# Delete draft
# --------------------------------------------------

@router.delete("/{report_id}")
def delete_history_report(
    report_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    delete_report(
        db=db,
        current_user=current_user,
        report_id=report_id,
    )

    return {
        "success": True,
        "message": "Accomplishment report deleted successfully",
        "data": None,
    }