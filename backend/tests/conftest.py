import os
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError
from sqlalchemy.orm import sessionmaker

# Add the backend directory to Python's import path.
BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

EXPECTED_TEST_DATABASE = "task_tracker_test"
EXPECTED_TEST_USER = "task_test_user"

# Require explicit test database configuration.
TEST_DATABASE_URL = os.environ.get("DATABASE_URL")

if not TEST_DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL must be explicitly configured "
        "before running automated tests."
    )

# Validate the database URL before importing the application.
try:
    parsed_database_url = make_url(TEST_DATABASE_URL)
except ArgumentError:
    raise RuntimeError(
        "Invalid test database URL."
    ) from None

if parsed_database_url.drivername != "postgresql+psycopg":
    raise RuntimeError(
        "Tests require the PostgreSQL psycopg driver."
    )

if parsed_database_url.database != EXPECTED_TEST_DATABASE:
    raise RuntimeError(
        "Automated tests must use task_tracker_test."
    )

if parsed_database_url.query:
    raise RuntimeError(
        "Test database URL query parameters are not allowed."
    )

if parsed_database_url.username != EXPECTED_TEST_USER:
    raise RuntimeError(
        "Automated tests must use task_test_user."
    )

if not parsed_database_url.password:
    raise RuntimeError(
        "Test database password must be configured."
    )

# Disable automatic orphan cleanup in the test environment.
os.environ["ATTACHMENT_RECONCILIATION_CLEANUP_ENABLED"] = "false"

# Disable default attachment storage.
# Attachment tests explicitly configure temporary storage.
os.environ["STORAGE_PROVIDER"] = "disabled"

# Import the application only after validating the environment.
from fastapi.testclient import TestClient

from app.db.database import Base, get_db
from app.main import app

test_engine = create_engine(
    TEST_DATABASE_URL,
    pool_pre_ping=True,
)

TestingSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=test_engine,
)


def verify_test_database(connection):
    identity = connection.execute(
        text(
            """
            SELECT
                current_database() AS database_name,
                current_user AS connected_user,
                session_user AS authenticated_user,
                current_setting('is_superuser') AS is_superuser
            """
        )
    ).mappings().one()

    if identity["database_name"] != EXPECTED_TEST_DATABASE:
        raise RuntimeError(
            "Unsafe database connection detected. "
            "Automated tests have been stopped."
        )

    if (
        identity["connected_user"] != EXPECTED_TEST_USER
        or identity["authenticated_user"] != EXPECTED_TEST_USER
    ):
        raise RuntimeError(
            "Unsafe database user detected. "
            "Automated tests have been stopped."
        )

    if identity["is_superuser"] != "off":
        raise RuntimeError(
            "Automated tests must not use a superuser account."
        )

    role = connection.execute(
        text(
            """
            SELECT
                rolsuper,
                rolcreatedb,
                rolcreaterole,
                rolreplication,
                rolbypassrls
            FROM pg_roles
            WHERE rolname = current_user
            """
        )
    ).mappings().one()

    if any(role.values()):
        raise RuntimeError(
            "The test database user has excessive privileges."
        )

    can_access_application_database = connection.execute(
        text(
            """
            SELECT has_database_privilege(
                current_user,
                'task_tracker',
                'CONNECT'
            )
            """
        )
    ).scalar_one()

    if can_access_application_database:
        raise RuntimeError(
            "The test database user must not have access "
            "to the application database."
        )

    isolation_level = connection.execute(
        text("SHOW transaction_isolation")
    ).scalar_one()

    if isolation_level.lower() != "read committed":
        raise RuntimeError(
            "Tests require READ COMMITTED isolation."
        )


@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    try:
        with test_engine.begin() as connection:
            verify_test_database(connection)

            Base.metadata.create_all(
                bind=connection,
            )

        try:
            yield
        finally:
            with test_engine.begin() as connection:
                verify_test_database(connection)

                Base.metadata.drop_all(
                    bind=connection,
                )
    finally:
        test_engine.dispose()


@pytest.fixture
def db_session():
    with test_engine.connect() as connection:
        transaction = connection.begin()

        session = TestingSessionLocal(
            bind=connection,
            join_transaction_mode="create_savepoint",
        )

        try:
            yield session
        finally:
            session.close()

            if transaction.is_active:
                transaction.rollback()


@pytest.fixture
def client(db_session):
    def override_get_db():
        yield db_session

    previous_overrides = (
        app.dependency_overrides.copy()
    )

    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()

        app.dependency_overrides.update(
            previous_overrides
        )