import asyncio
import base64
import logging
import os
import subprocess
import sys
import threading
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, ValidationError

from app.documents.models import DetectedType, ExtractionMethod
from app.documents.reading import PageImage, TooLarge, UnreadableFile

logger = logging.getLogger(__name__)

API_ROOT = Path(__file__).resolve().parents[2]
READ_TIMEOUT_SECONDS = 20.0
MAX_WORKER_OUTPUT_BYTES = 32 * 1024 * 1024
WORKER_COMMAND = (sys.executable, "-m", "app.documents.read_worker")
_PASSED_ENVIRONMENT = ("PATH", "SYSTEMROOT", "TEMP", "TMP", "LANG", "LC_ALL")


@dataclass(frozen=True)
class ReadableContent:
    pages: int
    text_pages: dict[int, str]
    images: list[PageImage]
    page_texts: dict[int, str]

    @property
    def method(self) -> ExtractionMethod:
        if not self.images:
            return "text_layer"
        return "mixed" if self.text_pages else "vision"

    @property
    def all_text(self) -> str:
        return "\n".join(text for _, text in sorted({**self.page_texts, **self.text_pages}.items()))


class FileReader(Protocol):
    async def read(self, detected_type: DetectedType, content: bytes) -> ReadableContent: ...


class WorkerImage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    page: int
    jpeg_base64: str


class WorkerAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["read", "too_large", "unreadable"]
    pages: int | None = None
    page_texts: dict[int, str] = {}
    text_layer_pages: list[int] = []
    images: list[WorkerImage] = []
    error: str | None = None


class WorkerFileReader:
    def __init__(
        self,
        command: Sequence[str] = WORKER_COMMAND,
        timeout_seconds: float = READ_TIMEOUT_SECONDS,
    ) -> None:
        self.command = tuple(command)
        self.timeout_seconds = timeout_seconds

    async def read(self, detected_type: DetectedType, content: bytes) -> ReadableContent:
        try:
            output = await asyncio.to_thread(self.run, detected_type, content)
        except ReaderUnavailable:
            raise
        except RuntimeError as error:
            raise ReaderUnavailable(type(error).__name__) from error
        return readable_from(parsed_answer(output))

    def run(self, detected_type: DetectedType, content: bytes) -> bytes:
        process = self.start(detected_type)
        timed_out = threading.Event()

        def stop() -> None:
            timed_out.set()
            process.kill()

        timer = threading.Timer(self.timeout_seconds, stop)
        try:
            timer.start()
        except RuntimeError as error:
            process.kill()
            process.wait()
            raise ReaderUnavailable(type(error).__name__) from error
        try:
            output = exchange(process, content)
            returncode = process.wait()
        finally:
            timer.cancel()
            if process.poll() is None:
                process.kill()
                process.wait()
        if timed_out.is_set():
            raise UnreadableFile("reading the file took too long")
        if len(output) > MAX_WORKER_OUTPUT_BYTES:
            raise UnreadableFile("the file reader answered too much")
        if returncode != 0:
            raise UnreadableFile(f"the file reader stopped with code {returncode}")
        return output

    def start(self, detected_type: DetectedType) -> subprocess.Popen[bytes]:
        try:
            return subprocess.Popen(  # noqa: S603
                [*self.command, detected_type],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                cwd=API_ROOT,
                env=worker_environment(),
            )
        except OSError as error:
            raise ReaderUnavailable(type(error).__name__) from error


class ReaderUnavailable(RuntimeError):
    def __init__(self, cause: str) -> None:
        super().__init__(f"the file reader could not be started ({cause})")


def exchange(process: subprocess.Popen[bytes], content: bytes) -> bytes:
    stdin, stdout = process.stdin, process.stdout
    if stdin is None or stdout is None:
        raise UnreadableFile("the file reader has no pipes")
    try:
        stdin.write(content)
        stdin.close()
    except OSError:
        pass
    output = stdout.read(MAX_WORKER_OUTPUT_BYTES + 1)
    if len(output) > MAX_WORKER_OUTPUT_BYTES:
        process.kill()
    stdout.close()
    return output


def worker_environment() -> dict[str, str]:
    passed = {name: os.environ[name] for name in _PASSED_ENVIRONMENT if name in os.environ}
    return {**passed, "PYTHONPATH": str(API_ROOT), "PYTHONIOENCODING": "utf-8"}


def parsed_answer(output: bytes) -> WorkerAnswer:
    try:
        return WorkerAnswer.model_validate_json(output)
    except ValidationError as error:
        raise UnreadableFile("the file reader's answer is not valid") from error


def readable_from(answer: WorkerAnswer) -> ReadableContent:
    if answer.status == "too_large":
        raise TooLarge(pages=answer.pages)
    if answer.status == "unreadable":
        logger.info("A document could not be read (%s)", answer.error or "unknown")
        raise UnreadableFile(answer.error or "unreadable")
    text_pages = {
        page: answer.page_texts[page]
        for page in answer.text_layer_pages
        if page in answer.page_texts
    }
    if not answer.pages or (not text_pages and not answer.images):
        raise UnreadableFile("the file reader found nothing to read")
    return ReadableContent(
        pages=answer.pages,
        text_pages=text_pages,
        images=[
            PageImage(page=image.page, jpeg=base64.b64decode(image.jpeg_base64, validate=True))
            for image in answer.images
        ],
        page_texts=dict(answer.page_texts),
    )
