
import asyncio
import json
from collections import deque
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse

from app.core.config import settings
from app.main import app
from app.middleware.request_size_limit import (
    RequestSizeLimitMiddleware,
)

MAX_REQUEST_SIZE = 1024
ALLOWED_ORIGIN = "http://localhost:3000"

UPLOAD_PATH = (
    f"/api/v1/tasks/{uuid4()}/attachments"
)


def create_scope(
    *,
    path=UPLOAD_PATH,
    method="POST",
    headers=None,
    root_path="",
):
    return {
        "type": "http",
        "asgi": {
            "version": "3.0",
            "spec_version": "2.4",
        },
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "root_path": root_path,
        "query_string": b"",
        "headers": headers or [],
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }


def create_request_messages(chunks):
    if not chunks:
        return [
            {
                "type": "http.request",
                "body": b"",
                "more_body": False,
            }
        ]

    return [
        {
            "type": "http.request",
            "body": chunk,
            "more_body": index < len(chunks) - 1,
        }
        for index, chunk in enumerate(chunks)
    ]


async def execute_request(
    *,
    scope,
    messages,
    max_request_size=MAX_REQUEST_SIZE,
    enable_cors=False,
):
    incoming_messages = deque(messages)
    outgoing_messages = []

    state = {
        "app_called": False,
        "received_body": b"",
        "receive_calls": 0,
    }

    async def downstream_app(
        scope,
        receive,
        send,
    ):
        state["app_called"] = True

        chunks = []

        while True:
            message = await receive()

            if message["type"] == "http.disconnect":
                return

            chunks.append(
                message.get("body", b"")
            )

            if not message.get("more_body", False):
                break

        body = b"".join(chunks)

        state["received_body"] = body

        response = JSONResponse(
            {
                "success": True,
                "received_size": len(body),
            }
        )

        await response(
            scope,
            receive,
            send,
        )

    async def receive():
        state["receive_calls"] += 1

        if incoming_messages:
            return incoming_messages.popleft()

        return {
            "type": "http.disconnect",
        }

    async def send(message):
        outgoing_messages.append(message)

    middleware = RequestSizeLimitMiddleware(
        downstream_app,
        max_request_size=max_request_size,
    )

    if enable_cors:
        middleware = CORSMiddleware(
            middleware,
            allow_origins=[ALLOWED_ORIGIN],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    await middleware(
        scope,
        receive,
        send,
    )

    response_start = next(
        (
            message
            for message in outgoing_messages
            if message["type"]
            == "http.response.start"
        ),
        None,
    )

    response_body = b"".join(
        message.get("body", b"")
        for message in outgoing_messages
        if message["type"]
        == "http.response.body"
    )

    return {
        "status": (
            response_start["status"]
            if response_start
            else None
        ),
        "headers": (
            dict(response_start["headers"])
            if response_start
            else {}
        ),
        "body": response_body,
        "messages": outgoing_messages,
        **state,
    }


def run_request(
    *,
    scope=None,
    chunks=None,
    messages=None,
    max_request_size=MAX_REQUEST_SIZE,
    enable_cors=False,
):
    if messages is None:
        messages = create_request_messages(
            chunks or []
        )

    return asyncio.run(
        execute_request(
            scope=scope or create_scope(),
            messages=messages,
            max_request_size=max_request_size,
            enable_cors=enable_cors,
        )
    )


# ============================================================
# Middleware configuration
# ============================================================


@pytest.mark.parametrize("limit", [0, -1])
def test_invalid_request_limit_rejected(limit):
    with pytest.raises(
        ValueError,
        match="Maximum request size must be positive",
    ):
        RequestSizeLimitMiddleware(
            app,
            max_request_size=limit,
        )


def test_configured_request_size():
    assert settings.attachment_max_request_size == (
        settings.ATTACHMENT_MAX_FILE_SIZE
        + settings.ATTACHMENT_REQUEST_OVERHEAD_BYTES
    )


def test_middleware_registration():
    middleware_names = [
        middleware.cls.__name__
        for middleware in app.user_middleware
    ]

    assert middleware_names.count(
        "CORSMiddleware"
    ) == 1

    assert middleware_names.count(
        "RequestSizeLimitMiddleware"
    ) == 1

    assert middleware_names.index(
        "CORSMiddleware"
    ) < middleware_names.index(
        "RequestSizeLimitMiddleware"
    )


# ============================================================
# Valid request bodies
# ============================================================


def test_normal_request_accepted():
    body = b"Valid attachment request"

    result = run_request(
        scope=create_scope(
            headers=[
                (
                    b"content-length",
                    str(len(body)).encode(),
                )
            ],
        ),
        chunks=[body],
    )

    assert result["status"] == 200
    assert result["app_called"]
    assert result["received_body"] == body


def test_exact_maximum_request_size_accepted():
    body = b"x" * MAX_REQUEST_SIZE

    result = run_request(
        scope=create_scope(
            headers=[
                (
                    b"content-length",
                    str(len(body)).encode(),
                )
            ],
        ),
        chunks=[body],
    )

    assert result["status"] == 200
    assert result["app_called"]
    assert result["received_body"] == body


def test_empty_request_passes_middleware():
    result = run_request(
        scope=create_scope(
            headers=[
                (b"content-length", b"0")
            ],
        ),
    )

    assert result["status"] == 200
    assert result["app_called"]
    assert result["received_body"] == b""


def test_request_without_content_length_accepted():
    body = b"Request without Content-Length"

    result = run_request(
        chunks=[body],
    )

    assert result["status"] == 200
    assert result["received_body"] == body


def test_valid_chunked_request_accepted():
    chunks = [
        b"a" * 256,
        b"b" * 256,
        b"c" * 256,
    ]

    result = run_request(
        scope=create_scope(
            headers=[
                (
                    b"transfer-encoding",
                    b"chunked",
                )
            ],
        ),
        chunks=chunks,
    )

    assert result["status"] == 200
    assert result["app_called"]
    assert result["received_body"] == b"".join(
        chunks
    )


def test_empty_intermediate_chunks():
    chunks = [
        b"first",
        b"",
        b"second",
        b"",
        b"third",
    ]

    result = run_request(
        chunks=chunks,
    )

    assert result["status"] == 200

    assert result["received_body"] == (
        b"firstsecondthird"
    )


# ============================================================
# Oversized requests
# ============================================================


def test_oversized_content_length_rejected():
    result = run_request(
        scope=create_scope(
            headers=[
                (
                    b"content-length",
                    str(
                        MAX_REQUEST_SIZE + 1
                    ).encode(),
                )
            ],
        ),
        chunks=[b"small body"],
    )

    assert result["status"] == 413
    assert not result["app_called"]

    # The body must not be read when the
    # declared request size is already excessive.
    assert result["receive_calls"] == 0

    response = json.loads(result["body"])

    assert "maximum allowed size" in (
        response["detail"]
    )


def test_oversized_actual_body_rejected():
    result = run_request(
        chunks=[
            b"x" * (MAX_REQUEST_SIZE + 1)
        ],
    )

    assert result["status"] == 413
    assert not result["app_called"]


def test_oversized_chunked_request_rejected():
    result = run_request(
        scope=create_scope(
            headers=[
                (
                    b"transfer-encoding",
                    b"chunked",
                )
            ],
        ),
        chunks=[
            b"a" * 512,
            b"b" * 512,
            b"c",
            b"unread chunk",
        ],
    )

    assert result["status"] == 413
    assert not result["app_called"]

    # Stop receiving immediately when the
    # configured size limit is exceeded.
    assert result["receive_calls"] == 3


def test_underreported_content_length_cannot_bypass_limit():
    result = run_request(
        scope=create_scope(
            headers=[
                (b"content-length", b"10")
            ],
        ),
        chunks=[
            b"x" * (MAX_REQUEST_SIZE + 1)
        ],
    )

    assert result["status"] == 413
    assert not result["app_called"]


# ============================================================
# Invalid Content-Length headers
# ============================================================


@pytest.mark.parametrize(
    "content_length",
    [
        b"",
        b"-1",
        b"abc",
        b"1.5",
        b"+10",
        b"10,20",
        b" 10",
    ],
)
def test_invalid_content_length_rejected(
    content_length,
):
    result = run_request(
        scope=create_scope(
            headers=[
                (
                    b"content-length",
                    content_length,
                )
            ],
        ),
        chunks=[b"test"],
    )

    assert result["status"] == 400
    assert not result["app_called"]
    assert result["receive_calls"] == 0


def test_duplicate_content_length_rejected():
    result = run_request(
        scope=create_scope(
            headers=[
                (b"content-length", b"4"),
                (b"content-length", b"4"),
            ],
        ),
        chunks=[b"test"],
    )

    assert result["status"] == 400
    assert not result["app_called"]
    assert result["receive_calls"] == 0


@pytest.mark.parametrize(
    "declared_length",
    [b"2", b"10"],
)
def test_content_length_mismatch_rejected(
    declared_length,
):
    result = run_request(
        scope=create_scope(
            headers=[
                (
                    b"content-length",
                    declared_length,
                )
            ],
        ),
        chunks=[b"test"],
    )

    assert result["status"] == 400
    assert not result["app_called"]

    response = json.loads(result["body"])

    assert "does not match Content-Length" in (
        response["detail"]
    )


# ============================================================
# Client disconnection
# ============================================================


def test_client_disconnect_before_body():
    result = run_request(
        messages=[
            {
                "type": "http.disconnect",
            }
        ],
    )

    assert not result["app_called"]
    assert result["status"] is None
    assert result["messages"] == []


def test_client_disconnect_during_upload():
    result = run_request(
        messages=[
            {
                "type": "http.request",
                "body": b"partial upload",
                "more_body": True,
            },
            {
                "type": "http.disconnect",
            },
        ],
    )

    assert not result["app_called"]
    assert result["status"] is None
    assert result["messages"] == []


# ============================================================
# Route protection and scope
# ============================================================


def test_trailing_slash_endpoint_protected():
    result = run_request(
        scope=create_scope(
            path=UPLOAD_PATH + "/",
        ),
        chunks=[
            b"x" * (MAX_REQUEST_SIZE + 1)
        ],
    )

    assert result["status"] == 413
    assert not result["app_called"]


def test_root_path_endpoint_protected():
    result = run_request(
        scope=create_scope(
            path="/gateway" + UPLOAD_PATH,
            root_path="/gateway",
        ),
        chunks=[
            b"x" * (MAX_REQUEST_SIZE + 1)
        ],
    )

    assert result["status"] == 413
    assert not result["app_called"]


@pytest.mark.parametrize(
    ("path", "method"),
    [
        ("/api/v1/auth/login", "POST"),
        ("/api/v1/tasks", "POST"),
        ("/api/v1/health", "GET"),
        (UPLOAD_PATH, "GET"),
        (UPLOAD_PATH, "PATCH"),
        (UPLOAD_PATH, "DELETE"),
        (UPLOAD_PATH + "/download", "POST"),
    ],
)
def test_unrelated_requests_unaffected(
    path,
    method,
):
    body = b"x" * (MAX_REQUEST_SIZE + 1)

    result = run_request(
        scope=create_scope(
            path=path,
            method=method,
        ),
        chunks=[body],
    )

    assert result["status"] == 200
    assert result["app_called"]
    assert result["received_body"] == body


@pytest.mark.parametrize(
    "scope_type",
    ["websocket", "lifespan"],
)
def test_non_http_scope_unaffected(scope_type):
    received_scopes = []

    async def downstream_app(
        scope,
        receive,
        send,
    ):
        received_scopes.append(scope)

    async def receive():
        raise AssertionError(
            "Middleware must not read this scope"
        )

    async def send(message):
        raise AssertionError(
            "Unexpected middleware response"
        )

    middleware = RequestSizeLimitMiddleware(
        downstream_app,
        max_request_size=MAX_REQUEST_SIZE,
    )

    scope = {
        "type": scope_type,
    }

    asyncio.run(
        middleware(
            scope,
            receive,
            send,
        )
    )

    assert received_scopes == [scope]


# ============================================================
# CORS compatibility
# ============================================================


def test_cors_headers_preserved_on_rejection():
    result = run_request(
        scope=create_scope(
            headers=[
                (
                    b"origin",
                    ALLOWED_ORIGIN.encode(),
                ),
                (
                    b"content-length",
                    str(
                        MAX_REQUEST_SIZE + 1
                    ).encode(),
                ),
            ],
        ),
        chunks=[b"test"],
        enable_cors=True,
    )

    assert result["status"] == 413
    assert not result["app_called"]

    assert result["headers"][
        b"access-control-allow-origin"
    ] == ALLOWED_ORIGIN.encode()

    assert result["headers"][
        b"access-control-allow-credentials"
    ] == b"true"


def test_cors_preflight_unaffected():
    result = run_request(
        scope=create_scope(
            method="OPTIONS",
            headers=[
                (
                    b"origin",
                    ALLOWED_ORIGIN.encode(),
                ),
                (
                    b"access-control-request-method",
                    b"POST",
                ),
                (
                    b"access-control-request-headers",
                    b"authorization,content-type",
                ),
            ],
        ),
        enable_cors=True,
    )

    assert result["status"] == 200
    assert not result["app_called"]

    assert result["headers"][
        b"access-control-allow-origin"
    ] == ALLOWED_ORIGIN.encode()


# ============================================================
# Actual FastAPI application integration
# ============================================================


def test_application_health_endpoint():
    with TestClient(app) as client:
        response = client.get(
            "/api/v1/health"
        )

    assert response.status_code == 200
    assert response.json()["data"]["status"] == "UP"


def test_application_rejects_oversized_request():
    with TestClient(app) as client:
        response = client.post(
            UPLOAD_PATH,
            headers={
                "Content-Length": str(
                    settings.attachment_max_request_size
                    + 1
                ),
                "Origin": ALLOWED_ORIGIN,
            },
            content=b"test",
        )

    assert response.status_code == 413

    assert response.headers[
        "access-control-allow-origin"
    ] == ALLOWED_ORIGIN

    assert "maximum allowed size" in (
        response.json()["detail"]
    )


def test_application_rejects_oversized_actual_body():
    body = b"x" * (
        settings.attachment_max_request_size + 1
    )

    with TestClient(app) as client:
        response = client.post(
            UPLOAD_PATH,
            content=body,
            headers={
                "Origin": ALLOWED_ORIGIN,
            },
        )

    assert response.status_code == 413

    assert response.headers[
        "access-control-allow-origin"
    ] == ALLOWED_ORIGIN
