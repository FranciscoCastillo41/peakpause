from pathlib import Path

import pytest

from ratereader import documents
from ratereader.documents import Document, fetch, read_pages


def test_a_changed_file_is_refused(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(documents, "DOWNLOADS", tmp_path)
    (tmp_path / "rates.pdf").write_bytes(b"a newer rate sheet")
    with pytest.raises(ValueError, match="not the file its questions were written for"):
        read_pages(Document("rates", "Rates", "https://example.com/rates.pdf", "0" * 64))


def test_a_changed_download_is_not_kept(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    source = tmp_path / "source.pdf"
    source.write_bytes(b"a newer rate sheet")
    downloads = tmp_path / "data"
    monkeypatch.setattr(documents, "DOWNLOADS", downloads)
    with pytest.raises(ValueError, match="not the file"):
        fetch(Document("rates", "Rates", source.as_uri(), "0" * 64))
    assert not downloads.exists()
