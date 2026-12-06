"""
Request ids for log lines.

Node sends an X-Request-Id with every /match call. We keep it in a context
variable for the length of the request and stamp it onto every log record,
so one user's request can be followed across both services' logs.
"""
import logging
import re
import uuid
from contextvars import ContextVar

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")

_SAFE_ID = re.compile(r"^[\w-]{1,64}$")


def pick_request_id(incoming: str | None) -> str:
    """Use the caller's id if it is short and plain, otherwise make a new one."""
    return incoming if incoming and _SAFE_ID.match(incoming) else uuid.uuid4().hex


def install_log_record_factory() -> None:
    """Make every log record carry `request_id` (works for any handler, including pytest's)."""
    base_factory = logging.getLogRecordFactory()
    if getattr(base_factory, "_adds_request_id", False):
        return

    def factory(*args, **kwargs):
        record = base_factory(*args, **kwargs)
        record.request_id = request_id_var.get()
        return record

    factory._adds_request_id = True
    logging.setLogRecordFactory(factory)
