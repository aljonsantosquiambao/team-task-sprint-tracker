
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.user import User
from app.schemas.report import (
    AccomplishmentReportExportRequest,
    AccomplishmentReportRequest,
)
from app.services.pdf_service import generate_accomplishment_pdf
from app.services.report_service import (
    get_accomplishment_report,
    get_report_user,
)

router = APIRouter()


@router.get("/accomplishments")
def get_accomplishments(
    payload: Annotated[AccomplishmentReportRequest, Query()],
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = get_accomplishment_report(
        db=db,
        request=payload,
        current_user=current_user,
    )

    return {
        "success": True,
        "message": "Accomplishment report retrieved successfully",
        "data": report.model_dump(mode="json"),
    }


@router.post(
    "/accomplishments/export",
    response_class=Response,
    responses={
        200: {
            "content": {
                "application/pdf": {}
            },
            "description": "Generated accomplishment report PDF",
        }
    },
)
def export_accomplishments(
    payload: AccomplishmentReportExportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate and download an accomplishment report."""

    # Validate employee selection and access permissions.
    report_user = get_report_user(
        db=db,
        current_user=current_user,
        user_id=payload.user_id,
    )

    # Use the verified employee identity from the database.
    report = payload.model_copy(
        update={
            "user_id": report_user.id,
            "full_name": report_user.full_name,
        }
    )

    # Generate PDF in memory.
    pdf_bytes = generate_accomplishment_pdf(report)

    filename = (
        f"Accomplishment_Report_"
        f"{report.start_date.isoformat()}_"
        f"{report.end_date.isoformat()}.pdf"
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
