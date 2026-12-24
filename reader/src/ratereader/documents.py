import hashlib
import json
import re
import urllib.request
from dataclasses import dataclass
from pathlib import Path

from pypdf import PdfReader

from ratereader.tables import Column, table_columns

ROOT = Path(__file__).parents[2]
DOWNLOADS = ROOT / "data"
MAX_BYTES = 50_000_000


@dataclass(frozen=True)
class Line:
    page: int
    text: str
    columns: tuple[Column, ...] = ()


@dataclass(frozen=True)
class Document:
    name: str
    title: str
    url: str
    sha256: str

    @property
    def path(self) -> Path:
        return DOWNLOADS / f"{self.name}.pdf"


def load_documents() -> dict[str, Document]:
    listed = json.loads((ROOT / "documents.json").read_text())
    return {name: Document(name, **fields) for name, fields in listed.items()}


def fetch(document: Document) -> None:
    if not document.path.exists():
        # The commission's site turns away clients that don't say who they are.
        request = urllib.request.Request(document.url, headers={"User-Agent": "ratereader"})  # noqa: S310
        with urllib.request.urlopen(request, timeout=120) as response:  # noqa: S310
            content = response.read(MAX_BYTES)
        _verify(document, content)
        DOWNLOADS.mkdir(exist_ok=True)
        document.path.write_bytes(content)


def read_pages(document: Document) -> list[list[Line]]:
    _verify(document, document.path.read_bytes())
    return [
        _lines(number, page.extract_text(extraction_mode="layout"))
        for number, page in enumerate(PdfReader(document.path).pages, 1)
    ]


def _verify(document: Document, content: bytes) -> None:
    if hashlib.sha256(content).hexdigest() != document.sha256:
        raise ValueError(f"{document.name} is not the file its questions were written for")


def _lines(page: int, layout: str) -> list[Line]:
    lines = [line for line in layout.splitlines() if line.strip()]
    return [
        Line(page, re.sub(r" {3,}", "  ", line).strip(), columns)
        for line, columns in zip(lines, table_columns(lines), strict=True)
    ]
