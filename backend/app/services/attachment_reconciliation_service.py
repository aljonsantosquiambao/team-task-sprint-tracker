
import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime
from stat import S_ISREG

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.task_attachment import TaskAttachment
from app.services.local_storage_service import LocalStorageService
from app.services.storage_service import StorageError

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class ReconciliationReport:
    database_count: int = 0
    storage_count: int = 0

    healthy_files: list[str] = field(
        default_factory=list,
    )

    orphaned_files: list[str] = field(
        default_factory=list,
    )

    missing_files: list[str] = field(
        default_factory=list,
    )

    protected_files: list[str] = field(
        default_factory=list,
    )

    skipped_files: list[str] = field(
        default_factory=list,
    )

    errors: list[str] = field(
        default_factory=list,
    )

    @property
    def healthy_count(self) -> int:
        return len(self.healthy_files)

    @property
    def orphaned_count(self) -> int:
        return len(self.orphaned_files)

    @property
    def missing_count(self) -> int:
        return len(self.missing_files)

    @property
    def protected_count(self) -> int:
        return len(self.protected_files)

    @property
    def error_count(self) -> int:
        return len(self.errors)

    def to_dict(self) -> dict:
        return {
            "database_count": self.database_count,
            "storage_count": self.storage_count,
            "healthy_count": self.healthy_count,
            "orphaned_count": self.orphaned_count,
            "missing_count": self.missing_count,
            "protected_count": self.protected_count,
            "error_count": self.error_count,
            "healthy_files": self.healthy_files,
            "orphaned_files": self.orphaned_files,
            "missing_files": self.missing_files,
            "protected_files": self.protected_files,
            "skipped_files": self.skipped_files,
            "errors": self.errors,
        }


def scan_local_storage(
    storage: LocalStorageService,
    report: ReconciliationReport,
) -> dict[str, float]:
    """Scan valid attachment files without modifying storage."""

    files: dict[str, float] = {}

    tasks_path = storage.root_path / "tasks"

    if tasks_path.is_symlink():
        report.errors.append(
            "Symbolic link detected in tasks directory"
        )
        return files

    if not tasks_path.exists():
        return files

    try:
        for task_path in sorted(tasks_path.iterdir()):
            if (
                task_path.is_symlink()
                or not task_path.is_dir()
            ):
                report.skipped_files.append(
                    task_path.relative_to(
                        storage.root_path
                    ).as_posix()
                )
                continue

            for file_path in sorted(task_path.iterdir()):
                storage_key = file_path.relative_to(
                    storage.root_path
                ).as_posix()

                try:
                    if file_path.is_symlink():
                        report.skipped_files.append(
                            storage_key
                        )
                        continue

                    if (
                        storage.KEY_PATTERN.fullmatch(
                            storage_key
                        )
                        is None
                    ):
                        report.skipped_files.append(
                            storage_key
                        )
                        continue

                    file_stat = file_path.lstat()

                    if not S_ISREG(file_stat.st_mode):
                        report.skipped_files.append(
                            storage_key
                        )
                        continue

                    files[storage_key] = (
                        file_stat.st_mtime
                    )

                except OSError:
                    logger.exception(
                        "Unable to inspect attachment: %s",
                        storage_key,
                    )

                    report.errors.append(
                        f"Unable to inspect: {storage_key}"
                    )

    except OSError:
        logger.exception(
            "Unable to scan attachment storage"
        )

        report.errors.append(
            "Unable to scan attachment storage"
        )

    return files


def reconcile_attachments(
    *,
    db: Session,
    storage: LocalStorageService,
    grace_seconds: int = 86400,
    now: datetime | None = None,
) -> ReconciliationReport:
    """Compare database records and local storage in dry-run mode."""

    if grace_seconds < 0:
        raise ValueError(
            "Grace period cannot be negative"
        )

    current_time = now or datetime.now(UTC)

    if current_time.utcoffset() is None:
        raise ValueError(
            "Current time must be timezone-aware"
        )

    cutoff = (
        current_time.timestamp() - grace_seconds
    )

    report = ReconciliationReport()

    # Read only records associated with local storage.
    database_keys = set(
        db.scalars(
            select(TaskAttachment.storage_key).where(
                TaskAttachment.storage_provider
                == storage.provider
            )
        ).all()
    )

    # Protect keys referenced by any configured provider.
    referenced_keys = set(
        db.scalars(
            select(TaskAttachment.storage_key)
        ).all()
    )

    report.database_count = len(database_keys)

    storage_files = scan_local_storage(
        storage,
        report,
    )

    report.storage_count = len(storage_files)

    for storage_key in sorted(database_keys):
        try:
            if storage.exists(
                storage_key=storage_key
            ):
                report.healthy_files.append(
                    storage_key
                )
            else:
                report.missing_files.append(
                    storage_key
                )

        except StorageError:
            logger.exception(
                "Unable to verify attachment: %s",
                storage_key,
            )

            report.errors.append(
                f"Unable to verify: {storage_key}"
            )

    for storage_key, modified_at in sorted(
        storage_files.items()
    ):
        if storage_key in database_keys:
            continue

        if storage_key in referenced_keys:
            report.protected_files.append(
                storage_key
            )
            continue

        if modified_at >= cutoff:
            report.protected_files.append(
                storage_key
            )
            continue

        # Recheck metadata to reduce stale scan results.
        existing_id = db.scalar(
            select(TaskAttachment.id).where(
                TaskAttachment.storage_key
                == storage_key
            )
        )

        if existing_id is not None:
            report.protected_files.append(
                storage_key
            )
            continue

        report.orphaned_files.append(
            storage_key
        )

    logger.info(
        "Attachment reconciliation completed: "
        "database=%s storage=%s healthy=%s "
        "orphaned=%s missing=%s protected=%s errors=%s",
        report.database_count,
        report.storage_count,
        report.healthy_count,
        report.orphaned_count,
        report.missing_count,
        report.protected_count,
        report.error_count,
    )

    return report
