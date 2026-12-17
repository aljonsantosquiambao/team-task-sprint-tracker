
import argparse
import json
import logging

from app.core.config import settings
from app.db.database import SessionLocal
from app.models import TaskAttachment  # noqa: F401
from app.services.attachment_cleanup_service import (
    MINIMUM_GRACE_SECONDS,
    cleanup_orphaned_attachments,
)
from app.services.attachment_reconciliation_service import (
    reconcile_attachments,
)
from app.services.local_storage_service import LocalStorageService


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Inspect attachment storage consistency "
            "and optionally remove eligible orphaned files."
        ),
    )

    parser.add_argument(
        "--grace-seconds",
        type=int,
        default=settings.ATTACHMENT_RECONCILIATION_GRACE_SECONDS,
        help="Minimum age of an orphan cleanup candidate",
    )

    parser.add_argument(
        "--apply",
        action="store_true",
        help="Explicitly enable physical orphan file deletion",
    )

    parser.add_argument(
        "--max-delete-files",
        type=int,
        default=settings.ATTACHMENT_RECONCILIATION_MAX_DELETE_FILES,
        help="Maximum number of files to process for deletion",
    )

    args = parser.parse_args()

    if args.grace_seconds < 3600:
        parser.error(
            "Grace period must be at least 3600 seconds"
        )

    if not (
        1 <= args.max_delete_files
        <= settings.ATTACHMENT_RECONCILIATION_MAX_DELETE_FILES
    ):
        parser.error(
            "Deletion limit exceeds the configured maximum"
        )

    if args.apply:
        if not settings.ATTACHMENT_RECONCILIATION_CLEANUP_ENABLED:
            parser.error(
                "Attachment cleanup is disabled by configuration"
            )

        if args.grace_seconds < MINIMUM_GRACE_SECONDS:
            parser.error(
                "Cleanup requires a minimum grace period "
                "of 86400 seconds"
            )

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

    if settings.STORAGE_PROVIDER != "local":
        parser.error(
            "Reconciliation requires local storage"
        )

    storage = LocalStorageService(
        root_path=settings.ATTACHMENT_STORAGE_PATH,
    )

    with SessionLocal() as db:
        if args.apply:
            report = cleanup_orphaned_attachments(
                db=db,
                storage=storage,
                cleanup_enabled=(
                    settings.ATTACHMENT_RECONCILIATION_CLEANUP_ENABLED
                ),
                grace_seconds=args.grace_seconds,
                max_delete_files=args.max_delete_files,
            )

            mode = "apply"

        else:
            report = reconcile_attachments(
                db=db,
                storage=storage,
                grace_seconds=args.grace_seconds,
            )

            mode = "dry-run"

    print(
        json.dumps(
            {
                "mode": mode,
                "storage_provider": storage.provider,
                "grace_seconds": args.grace_seconds,
                **report.to_dict(),
            },
            indent=2,
        )
    )

    return 1 if report.error_count else 0


if __name__ == "__main__":
    raise SystemExit(main())
