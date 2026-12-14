import base64
import json
import sys
from typing import Any

from app.documents.models import MAX_ATTACHMENT_BYTES, MEBIBYTE
from app.documents.reading import TooLarge, prepare_image, read_pdf

READ_MEMORY_BYTES = 1024 * MEBIBYTE
READ_CPU_SECONDS = 15


def limit_resources() -> None:
    if sys.platform == "win32":
        return
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (READ_MEMORY_BYTES, READ_MEMORY_BYTES))
    resource.setrlimit(resource.RLIMIT_CPU, (READ_CPU_SECONDS, READ_CPU_SECONDS))


def read_file(detected_type: str, content: bytes) -> dict[str, Any]:
    if detected_type == "pdf":
        reading = read_pdf(content)
        return {
            "status": "read",
            "pages": reading.page_count,
            "page_texts": reading.page_texts,
            "text_layer_pages": sorted(reading.text_pages),
            "images": [image_answer(image.page, image.jpeg) for image in reading.images],
        }
    if detected_type in ("png", "jpeg"):
        return {
            "status": "read",
            "pages": 1,
            "images": [image_answer(1, prepare_image(content))],
        }
    return {"status": "unreadable", "error": "UnsupportedType"}


def image_answer(page: int, jpeg: bytes) -> dict[str, Any]:
    return {"page": page, "jpeg_base64": base64.b64encode(jpeg).decode("ascii")}


def answer(detected_type: str, content: bytes) -> dict[str, Any]:
    try:
        return read_file(detected_type, content)
    except TooLarge as error:
        return {"status": "too_large", "pages": error.pages}
    except Exception as error:
        return {"status": "unreadable", "error": type(error).__name__}


def main() -> None:
    limit_resources()
    detected_type = sys.argv[1] if len(sys.argv) > 1 else "unknown"
    content = sys.stdin.buffer.read(MAX_ATTACHMENT_BYTES + 1)
    if len(content) > MAX_ATTACHMENT_BYTES:
        result: dict[str, Any] = {"status": "unreadable", "error": "FileTooBig"}
    else:
        result = answer(detected_type, content)
    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=True).encode("ascii"))
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()
