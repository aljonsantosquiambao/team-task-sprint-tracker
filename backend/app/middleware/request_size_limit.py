import re
from collections import deque

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

ATTACHMENT_UPLOAD_PATTERN = re.compile(
    r"^/api/v1/tasks/[^/]+/attachments/?$"
)

class RequestSizeLimitMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        max_request_size: int,
    ) -> None:
        if max_request_size <= 0:
            raise ValueError(
                "Maximum request size must be positive"
            )

        self.app = app
        self.max_request_size = max_request_size

    def is_attachment_upload(
        self,
        scope: Scope,
    ) -> bool:
        if scope["type"] != "http":
            return False

        if scope.get("method") != "POST":
            return False

        path = scope.get("path", "")
        root_path = scope.get("root_path", "")

        if root_path and path.startswith(root_path + "/"):
            path = path[len(root_path):]

        return (
            ATTACHMENT_UPLOAD_PATTERN.fullmatch(path)
            is not None
        )

    async def reject_request(
        self,
        scope: Scope,
        receive: Receive,
        send: Send,
        *,
        status_code: int,
        detail: str,
    ) -> None:
        response = JSONResponse(
            status_code=status_code,
            content={"detail": detail},
        )

        await response(scope, receive, send)

    async def reject_oversized_request(
        self,
        scope: Scope,
        receive: Receive,
        send: Send,
    ) -> None:
        await self.reject_request(
            scope,
            receive,
            send,
            status_code=413,
            detail=(
                "Attachment upload request exceeds "
                f"the maximum allowed size of "
                f"{self.max_request_size} bytes"
            ),
        )

    async def __call__(
        self,
        scope: Scope,
        receive: Receive,
        send: Send,
    ) -> None:
        if not self.is_attachment_upload(scope):
            await self.app(scope, receive, send)
            return

        content_lengths = [
            value
            for name, value in scope.get("headers", [])
            if name.lower() == b"content-length"
        ]

        if len(content_lengths) > 1:
            await self.reject_request(
                scope,
                receive,
                send,
                status_code=400,
                detail="Multiple Content-Length headers",
            )
            return

        declared_size = None

        if content_lengths:
            raw_length = content_lengths[0]

            if not raw_length.isdigit():
                await self.reject_request(
                    scope,
                    receive,
                    send,
                    status_code=400,
                    detail="Invalid Content-Length header",
                )
                return

            try:
                declared_size = int(raw_length)
            except ValueError:
                await self.reject_request(
                    scope,
                    receive,
                    send,
                    status_code=400,
                    detail="Invalid Content-Length header",
                )
                return

            if declared_size > self.max_request_size:
                await self.reject_oversized_request(
                    scope,
                    receive,
                    send,
                )
                return

        received_size = 0
        body_chunks: deque[bytes] = deque()

        while True:
            message = await receive()

            if message["type"] == "http.disconnect":
                return

            if message["type"] != "http.request":
                continue

            body = message.get("body", b"")
            received_size += len(body)

            if received_size > self.max_request_size:
                await self.reject_oversized_request(
                    scope,
                    receive,
                    send,
                )
                return

            if body:
                body_chunks.append(body)

            if not message.get("more_body", False):
                break

        if (
            declared_size is not None
            and received_size != declared_size
        ):
            await self.reject_request(
                scope,
                receive,
                send,
                status_code=400,
                detail="Request body size does not match Content-Length",
            )
            return

        body_completed = False

        async def replay_receive() -> Message:
            nonlocal body_completed

            if not body_completed:
                if body_chunks:
                    body = body_chunks.popleft()
                    more_body = bool(body_chunks)
                    body_completed = not more_body

                    return {
                        "type": "http.request",
                        "body": body,
                        "more_body": more_body,
                    }

                body_completed = True

                return {
                    "type": "http.request",
                    "body": b"",
                    "more_body": False,
                }

            return await receive()

        await self.app(
            scope,
            replay_receive,
            send,
        )
