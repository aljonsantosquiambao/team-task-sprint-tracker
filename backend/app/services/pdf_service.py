from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (
    Image,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.schemas.report import AccomplishmentReportExportRequest

TEMPLATE_DIR = Path(__file__).resolve().parents[1] / "templates"


def generate_accomplishment_pdf(
    report: AccomplishmentReportExportRequest,
) -> bytes:
    """Generate an accomplishment report using the DICT template layout."""

    buffer = BytesIO()

    document = SimpleDocTemplate(
        buffer,
        pagesize=LETTER,
        rightMargin=0.45 * inch,
        leftMargin=0.45 * inch,
        topMargin=0.35 * inch,
        bottomMargin=0.35 * inch,
        title="Accomplishment Report",
        author=report.full_name,
    )

    table_width = document.width - 12

    column_widths = [
        table_width / 2,
        table_width / 2,
    ]

    # --------------------------------------------------
    # Paragraph styles
    # --------------------------------------------------

    normal_style = ParagraphStyle(
        name="ReportNormal",
        fontName="Times-Roman",
        fontSize=11,
        leading=14,
        textColor=colors.black,
    )

    title_style = ParagraphStyle(
        name="ReportTitle",
        parent=normal_style,
        fontName="Times-Bold",
        fontSize=12,
        leading=16,
        alignment=TA_CENTER,
    )

    bullet_style = ParagraphStyle(
        name="ReportBullet",
        parent=normal_style,
        fontSize=13,
        leading=17,
        leftIndent=25,
        bulletIndent=8,
        spaceAfter=3,
    )

    signature_style = ParagraphStyle(
        name="ReportSignature",
        parent=normal_style,
        fontName="Times-Bold",
        alignment=TA_CENTER,
    )

    signature_position_style = ParagraphStyle(
        name="SignaturePosition",
        parent=normal_style,
        fontName="Times-Italic",
        fontSize=10,
        alignment=TA_CENTER,
    )

    story = []

    # --------------------------------------------------
    # DICT official letterhead
    # --------------------------------------------------

    letterhead_path = TEMPLATE_DIR / "dict_letterhead.png"

    if letterhead_path.exists():
        letterhead = Image(str(letterhead_path))

        scale = min(
            3.6 * inch / letterhead.imageWidth,
            0.9 * inch / letterhead.imageHeight,
        )

        letterhead.drawWidth = letterhead.imageWidth * scale
        letterhead.drawHeight = letterhead.imageHeight * scale
        letterhead.hAlign = "CENTER"

        story.append(letterhead)
        story.append(Spacer(1, 30))

    # --------------------------------------------------
    # Reporting period
    # --------------------------------------------------

    start_date = report.start_date
    end_date = report.end_date

    if start_date == end_date:
        period = start_date.strftime("%d %B %Y")

    elif (
        start_date.year == end_date.year
        and start_date.month == end_date.month
    ):
        period = (
            f"{start_date.day}-{end_date.day} "
            f"{end_date.strftime('%B %Y')}"
        )

    else:
        period = (
            f"{start_date.strftime('%d %B %Y')} - "
            f"{end_date.strftime('%d %B %Y')}"
        )

    # --------------------------------------------------
    # Main report table
    # --------------------------------------------------

    report_rows = [
        [
            Paragraph(
                "ACCOMPLISHMENT REPORT"
                f"<br/>For the Period {escape(period)}",
                title_style,
            ),
            "",
        ],
        [
            Paragraph(
                f"<b>NAME: {escape(report.full_name.upper())}</b>",
                normal_style,
            ),
            Paragraph(
                f"<b>POSITION:</b> {escape(report.position)}",
                normal_style,
            ),
        ],
        [
            Paragraph(
                f"<b>OFFICE:</b> {escape(report.office)}",
                normal_style,
            ),
            "",
        ],
    ]

    # Each accomplishment occupies a full-width row.
    # No internal horizontal borders between bullets.

    for accomplishment in report.accomplishments:
        safe_text = escape(
            accomplishment.strip()
        ).replace("\n", "<br/>")

        report_rows.append(
            [
                Paragraph(
                    safe_text,
                    bullet_style,
                    bulletText="\u2022",
                ),
                "",
            ]
        )

    # Provide additional space below the accomplishments.
    report_rows.append(
        [
            Spacer(1, 100),
            "",
        ]
    )

    report_table = Table(
        report_rows,
        colWidths=column_widths,
        repeatRows=3,
        splitByRow=1,
        splitInRow=1,
        hAlign="CENTER",
    )

    report_table_styles = [
        # Outer table border.
        ("BOX", (0, 0), (-1, -1), 0.8, colors.black),

        # General alignment and padding.
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),

        # Merge title and reporting period.
        ("SPAN", (0, 0), (1, 0)),
        ("LINEBELOW", (0, 0), (1, 0), 0.8, colors.black),

        # Separate name and position.
        ("LINEAFTER", (0, 1), (0, 1), 0.8, colors.black),
        ("LINEBELOW", (0, 1), (1, 1), 0.8, colors.black),

        # Merge office row.
        ("SPAN", (0, 2), (1, 2)),
        ("LINEBELOW", (0, 2), (1, 2), 0.8, colors.black),

        # Accomplishment section spacing.
        ("TOPPADDING", (0, 3), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 3), (-1, -1), 2),
        ("TOPPADDING", (0, 3), (-1, 3), 12),
    ]

    # Merge all accomplishment rows across both columns.
    for row_index in range(3, len(report_rows)):
        report_table_styles.append(
            ("SPAN", (0, row_index), (1, row_index))
        )

    report_table.setStyle(
        TableStyle(report_table_styles)
    )

    story.append(report_table)

    # --------------------------------------------------
    # Signature information
    # --------------------------------------------------

    submitted_date = (
        report.submitted_date.strftime("%B %d, %Y")
        if report.submitted_date
        else "________________"
    )

    approved_date = (
        report.approved_date.strftime("%B %d, %Y")
        if report.approved_date
        else "________________"
    )

    approver_name = escape(
        (report.approver_name or "________________").upper()
    )

    approver_position = escape(
        report.approver_position or ""
    )

    submitted_by = [
        Paragraph(
            "<b>SUBMITTED BY:</b>",
            normal_style,
        ),
        Spacer(1, 30),
        Paragraph(
            escape(report.full_name.upper()),
            signature_style,
        ),
        Paragraph(
            escape(report.position),
            signature_position_style,
        ),
        Spacer(1, 25),
    ]

    approved_by = [
        Paragraph(
            "<b>APPROVED BY:</b>",
            normal_style,
        ),
        Spacer(1, 30),
        Paragraph(
            approver_name,
            signature_style,
        ),
        Paragraph(
            approver_position,
            signature_position_style,
        ),
        Spacer(1, 25),
    ]

    signature_table = Table(
        [
            [
                submitted_by,
                approved_by,
            ],
            [
                Paragraph(
                    f"<b>DATE:</b> {submitted_date}",
                    normal_style,
                ),
                Paragraph(
                    f"<b>DATE:</b> {approved_date}",
                    normal_style,
                ),
            ],
        ],
        colWidths=column_widths,
        hAlign="CENTER",
    )

    signature_table.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.8, colors.black),
                ("INNERGRID", (0, 0), (-1, -1), 0.8, colors.black),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )

    # Keep signature and date sections together.
    story.append(
        KeepTogether([signature_table])
    )

    # --------------------------------------------------
    # Generate PDF
    # --------------------------------------------------

    document.build(story)

    pdf_bytes = buffer.getvalue()
    buffer.close()

    return pdf_bytes