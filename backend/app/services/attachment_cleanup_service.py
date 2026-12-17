
import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime
from stat import S_ISREG
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models.task import Task
from app.models.task_attachment import TaskAttachment
from app.services.attachment_reconciliation_service import (
    reconcile_attachments,
)
from app.services.local_storage_service import LocalStorageService
from app.services.storage_service import StorageError

logger = logging.getLogger(__name__)

MINIMUM_GRACE_SECONDS = 86400
MAX_DELETE_FILES = 1000


@dataclass(slots=True)
class CleanupReport:
    candidate_count: int = 0
    deleted_files: list[str] = field(default_factory=list)
    skipped_files: list[str] = field(default_factory=list)
    deferred_files: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)

    @property
    def deleted_count(self) -> int:
        return len(self.deleted_files)

    @property
    def skipped_count(self) -> int:
        return len(self.skipped_files)

    @property
    def error_count(self) -> int:
        return len(self.errors)

    def to_dict(self) -> dict:
        return {
            "candidate_count": self.candidate_count,
            "deleted_count": self.deleted_count,
            "skipped_count": self.skipped_count,
            "deferred_count": len(self.deferred_files),
            "error_count": self.error_count,
            "deleted_files": self.deleted_files,
            "skipped_files": self.skipped_files,
            "deferred_files": self.deferred_files,
            "errors": self.errors,
        }


def cleanup_orphaned_attachments(
    *,
    db: Session,
    storage: LocalStorageService,
    cleanup_enabled: bool = False,
    grace_seconds: int = MINIMUM_GRACE_SECONDS,
    max_delete_files: int = 100,
    now: datetime | None = None,
) -> CleanupReport:
    """Safely remove eligible, unreferenced local attachments."""

    if not cleanup_enabled:
        raise ValueError("Attachment cleanup is disabled")

    if grace_seconds < MINIMUM_GRACE_SECONDS:
        raise ValueError(
            "Cleanup grace period must be at least 86400 seconds"
        )

    if not 1 <= max_delete_files <= MAX_DELETE_FILES:
        raise ValueError("Invalid cleanup deletion limit")

    current_time = now or datetime.now(UTC)

    if current_time.utcoffset() is None:
        raise ValueError("Current time must be timezone-aware")

    cutoff = current_time.timestamp() - grace_seconds

    report = CleanupReport()

    # Require a dedicated session without an existing transaction.
    if db.in_transaction():
        raise ValueError(
            "Cleanup requires a dedicated database session"
        )

    with db.begin():
        isolation = db.execute(
            text("SHOW transaction_isolation")
        ).scalar_one()

        if isolation.lower() != "read committed":
            raise RuntimeError(
                "Cleanup requires READ COMMITTED isolation"
            )

        reconciliation = reconcile_attachments(
            db=db,
            storage=storage,
            grace_seconds=grace_seconds,
            now=current_time,
        )

    if reconciliation.error_count:
        report.errors.extend(reconciliation.errors)

        logger.error(
            "Attachment cleanup aborted due to reconciliation errors"
        )

        return report

    candidates = sorted(reconciliation.orphaned_files)

    report.candidate_count = len(candidates)

    selected_candidates = candidates[:max_delete_files]

    report.deferred_files.extend(
        candidates[max_delete_files:]
    )

    for index, storage_key in enumerate(selected_candidates):
        try:
            with db.begin():
                db.execute(
                    text("SET LOCAL lock_timeout = '5s'")
                )

                db.execute(
                    text("SET LOCAL statement_timeout = '15s'")
                )

                # Reject unexpected storage key formats.
                if storage.KEY_PATTERN.fullmatch(storage_key) is None:
                    report.skipped_files.append(storage_key)
                    continue

                task_id = UUID(storage_key.split("/")[1])

                # Use the same task row lock as attachment uploads.
                locked_task_id = db.scalar(
                    select(Task.id)
                    .where(Task.id == task_id)
                    .with_for_update()
                )

                # Fail closed when no task row is available to lock.
                if locked_task_id is None:
                    report.skipped_files.append(storage_key)

                    logger.warning(
                        "Cleanup skipped because task is missing: %s",
                        storage_key,
                    )

                    continue

                # Recheck references after acquiring the task lock.
                existing_attachment_id = db.scalar(
                    select(TaskAttachment.id).where(
                        TaskAttachment.storage_key == storage_key
                    )
                )

                if existing_attachment_id is not None:
                    report.skipped_files.append(storage_key)
                    continue

                file_path = storage.root_path / storage_key

                # Reject symbolic links and unexpected resolved paths.
                if file_path.resolve() != file_path:
                    report.skipped_files.append(storage_key)
                    continue

                try:
                    file_stat = file_path.lstat()
                except FileNotFoundError:
                    report.skipped_files.append(storage_key)
                    continue

                if not S_ISREG(file_stat.st_mode):
                    report.skipped_files.append(storage_key)
                    continue

                # Protect recently modified files.
                if file_stat.st_mtime >= cutoff:
                    report.skipped_files.append(storage_key)
                    continue

                # Confirm the file still exists through the storage service.
                if not storage.exists(storage_key=storage_key):
                    report.skipped_files.append(storage_key)
                    continue

                # Delete while the task row remains locked.
                storage.delete(storage_key=storage_key)

                report.deleted_files.append(storage_key)

                logger.info(
                    "Orphan attachment deleted: %s",
                    storage_key,
                )

        except (StorageError, OSError, ValueError, RuntimeError):
            logger.exception(
                "Orphan attachment cleanup failed: %s",
                storage_key,
            )

            report.errors.append(
                f"Cleanup failed: {storage_key}"
            )

            report.deferred_files.extend(
                selected_candidates[index + 1:]
            )

            break

        except Exception:
            logger.exception(
                "Unexpected attachment cleanup failure: %s",
                storage_key,
            )

            report.errors.append(
                f"Unexpected cleanup failure: {storage_key}"
            )

            report.deferred_files.extend(
                selected_candidates[index + 1:]
            )

            break

    logger.info(
        "Attachment cleanup completed: "
        "candidates=%s deleted=%s skipped=%s deferred=%s errors=%s",
        report.candidate_count,
        report.deleted_count,
        report.skipped_count,
        len(report.deferred_files),
        report.error_count,
    )

    return report
