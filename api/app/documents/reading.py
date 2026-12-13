import io
from dataclasses import dataclass, field

import pypdfium2 as pdfium
from PIL import Image, ImageOps, UnidentifiedImageError

from app.documents.models import (
    MAX_IMAGE_PIXELS,
    MAX_PDF_PAGES,
    MAX_READ_PAGE_TEXT_CHARS,
    TEXT_LAYER_MIN_CHARS,
    VISION_MAX_EDGE_PX,
)

JPEG_QUALITY = 85
IMAGE_FORMATS = ("PNG", "JPEG")


class UnreadableFile(ValueError):
    pass


class TooLarge(ValueError):
    def __init__(self, pages: int | None = None) -> None:
        super().__init__("the file is over the page or pixel limit")
        self.pages = pages


@dataclass(frozen=True)
class PageImage:
    page: int
    jpeg: bytes


@dataclass(frozen=True)
class PdfReading:
    page_count: int
    text_pages: dict[int, str] = field(default_factory=dict)
    images: list[PageImage] = field(default_factory=list)
    page_texts: dict[int, str] = field(default_factory=dict)


def has_text_layer(text: str) -> bool:
    return sum(1 for char in text if not char.isspace()) >= TEXT_LAYER_MIN_CHARS


def read_pdf(content: bytes) -> PdfReading:
    try:
        document = pdfium.PdfDocument(content)
    except pdfium.PdfiumError as error:
        raise UnreadableFile("the PDF cannot be opened") from error
    try:
        page_count = len(document)
        if page_count > MAX_PDF_PAGES:
            raise TooLarge(pages=page_count)
        if page_count == 0:
            raise UnreadableFile("the PDF has no pages")
        return read_pages(document, page_count)
    except pdfium.PdfiumError as error:
        raise UnreadableFile("the PDF cannot be read") from error
    finally:
        document.close()


def read_pages(document: pdfium.PdfDocument, page_count: int) -> PdfReading:
    texts: dict[int, str] = {}
    images: list[PageImage] = []
    every_text: dict[int, str] = {}
    for index in range(page_count):
        page = document[index]
        try:
            text = page_text(page)
            every_text[index + 1] = text
            if has_text_layer(text):
                texts[index + 1] = text
            else:
                images.append(PageImage(page=index + 1, jpeg=render_page(page)))
        finally:
            page.close()
    return PdfReading(page_count=page_count, text_pages=texts, images=images, page_texts=every_text)


def page_text(page: pdfium.PdfPage) -> str:
    text_page = page.get_textpage()
    try:
        count = min(text_page.count_chars(), MAX_READ_PAGE_TEXT_CHARS)
        if count <= 0:
            return ""
        text = str(text_page.get_text_range(count=count))
        return text.replace("\r\n", "\n")[:MAX_READ_PAGE_TEXT_CHARS]
    finally:
        text_page.close()


def render_page(page: pdfium.PdfPage) -> bytes:
    width, height = (float(value) for value in page.get_size())
    longest = max(width, height, 1.0)
    scale = min(VISION_MAX_EDGE_PX / longest, 4.0)
    bitmap = page.render(scale=scale)
    try:
        image: Image.Image = bitmap.to_pil()
        return to_jpeg(image)
    finally:
        bitmap.close()


def prepare_image(content: bytes) -> bytes:
    with open_image(content) as image:
        width, height = image.size
        if width * height > MAX_IMAGE_PIXELS:
            raise TooLarge(pages=1)
        try:
            image.draft("RGB", (VISION_MAX_EDGE_PX, VISION_MAX_EDGE_PX))
            image.thumbnail((VISION_MAX_EDGE_PX, VISION_MAX_EDGE_PX))
            upright = ImageOps.exif_transpose(image)
            return to_jpeg(upright)
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
            raise UnreadableFile("the image cannot be decoded") from error


def open_image(content: bytes) -> Image.Image:
    try:
        return Image.open(io.BytesIO(content), formats=IMAGE_FORMATS)
    except Image.DecompressionBombError as error:
        raise TooLarge(pages=1) from error
    except (UnidentifiedImageError, OSError, SyntaxError) as error:
        raise UnreadableFile("the image cannot be opened") from error


def to_jpeg(image: Image.Image) -> bytes:
    plain = Image.new("RGB", image.size, "white")
    source = image.convert("RGBA")
    plain.paste(source, mask=source.getchannel("A"))
    buffer = io.BytesIO()
    plain.save(buffer, format="JPEG", quality=JPEG_QUALITY)
    return buffer.getvalue()
