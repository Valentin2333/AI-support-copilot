from app.documents.models import DetectedType

PDF_MAGIC = b"%PDF-"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
JPEG_MAGIC = b"\xff\xd8\xff"
MAX_PDF_HEADER_OFFSET = 1024


def detect_type(content: bytes) -> DetectedType:
    if content.startswith(PNG_MAGIC):
        return "png"
    if content.startswith(JPEG_MAGIC):
        return "jpeg"
    if PDF_MAGIC in content[: MAX_PDF_HEADER_OFFSET + len(PDF_MAGIC)]:
        return "pdf"
    return "unknown"
