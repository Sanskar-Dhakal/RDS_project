"""
ingestion.py — Document parsing and chunking by topic/title

Improvements over v1:
  1. hi_res is always attempted first; fast mode fallback is explicit + logged.
  2. OCR on every extracted image — text stored in chunk's image_notes field
     and appended to full_text so it gets vectorised and is always searchable.
  3. ingest_from_json: image_notes are OCR'd inline if they look like file paths.
  4. _promote_headings heuristic is unchanged but only fires in fast fallback.
"""
import os, uuid, json, logging, warnings, base64, re
from pathlib import Path
from typing import Optional

warnings.filterwarnings("ignore")

import sys
sys.path.insert(0, str(Path(__file__).parent.parent))
from config import UNSTRUCTURED_API_KEY, UNSTRUCTURED_API_URL, MAX_CHUNK_CHARACTERS

from unstructured.chunking.title import chunk_by_title
from unstructured.documents.elements import (
    Title, NarrativeText, ListItem, Table, Image, Text,
    Header, Footer, TableChunk
)

log = logging.getLogger(__name__)
SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".doc"}
IMAGES_BASE_DIR      = "media"


# ── OCR helper ────────────────────────────────────────────────────────────────

def _ocr_image_file(image_path: str) -> str:
    """Run pytesseract OCR. Returns extracted text or empty string."""
    try:
        import pytesseract
        from PIL import Image as PILImage
        text = pytesseract.image_to_string(PILImage.open(image_path)).strip()
        if len(text) > 20:
            log.info(f"  OCR: {len(text)} chars from {Path(image_path).name}")
            return text
    except Exception as e:
        log.debug(f"  OCR skipped for {image_path}: {e}")
    return ""


# ── JSON-based manual ingestion ───────────────────────────────────────────────

def ingest_from_json(json_data: dict, document_id: Optional[str] = None, output_dir: str = ".") -> dict:
    """
    Ingest a document from the sample_document_chunks.json format.
    image_notes are appended to full_text so they get embedded and are searchable.
    """
    document_id  = document_id or str(uuid.uuid4())[:8]
    filename     = json_data.get("filename", f"{document_id}.json")
    doc_name     = json_data.get("document_name", filename)
    raw_chunks   = json_data.get("chunks", [])

    if not raw_chunks:
        raise ValueError("JSON has no 'chunks' array. Please add at least one chunk.")

    images_dir = Path(output_dir) / IMAGES_BASE_DIR / document_id
    images_dir.mkdir(parents=True, exist_ok=True)

    chunks, manifest = [], []
    for idx, raw in enumerate(raw_chunks):
        section_title = (raw.get("section_title") or "").strip() or f"Section {idx + 1}"
        section_title = _clean_title(section_title)

        chunk_id    = f"{document_id}_chunk_{idx:04d}"
        page_number = raw.get("page_number") or (idx + 1)
        content     = (raw.get("content") or "").strip()
        has_table   = bool(raw.get("has_table", False))
        table_html  = raw.get("table_html", "") or ""
        image_notes = raw.get("image_notes", "") or ""

        # If image_notes looks like a file path, try to OCR it
        if image_notes and Path(image_notes).exists():
            ocr_text = _ocr_image_file(image_notes)
            if ocr_text:
                image_notes = ocr_text

        # Build searchable full text: content + image text + table HTML stripped
        full_text = content
        if image_notes:
            full_text = f"{content}\n\n[Image content: {image_notes}]".strip()
        if has_table and table_html:
            table_plain = re.sub(r"<[^>]+>", " ", table_html).strip()
            full_text = f"{full_text}\n\n[Table: {table_plain}]".strip()

        element_type = "text"
        if has_table and image_notes:
            element_type = "mixed"
        elif has_table:
            element_type = "table"
        elif image_notes:
            element_type = "image"

        chunks.append({
            "chunk_id":      chunk_id,
            "document_id":   document_id,
            "filename":      filename,
            "section_title": section_title,
            "page_number":   page_number,
            "chunk_index":   idx,
            "element_type":  element_type,
            "text":          full_text,
            "has_table":     has_table,
            "table_html":    table_html,
            "image_paths":   [],
            "metadata": {
                "document_name": doc_name,
                "description":   json_data.get("description", ""),
                "notes":         raw.get("notes", ""),
            },
        })
        manifest.append({
            "chunk_id":      chunk_id,
            "section_title": section_title,
            "page_number":   page_number,
            "chunk_index":   idx,
            "element_type":  element_type,
        })

    stats = {
        "total_chunks": len(chunks),
        "total_images": 0,
        "total_tables": sum(1 for c in chunks if c["has_table"]),
    }
    result = {
        "document_id": document_id,
        "filename":    filename,
        "chunks":      chunks,
        "manifest":    manifest,
        "stats":       stats,
    }
    manifest_path = images_dir / "manifest.json"
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)
    log.info(f"JSON manifest saved → {manifest_path} ({len(chunks)} chunks)")
    return result


# ── PDF / DOCX / TXT file ingestion ──────────────────────────────────────────

def ingest_document(file_path: str, document_id: Optional[str] = None, output_dir: str = ".") -> dict:
    file_path   = Path(file_path)
    _validate_file(file_path)
    document_id = document_id or str(uuid.uuid4())
    images_dir  = Path(output_dir) / IMAGES_BASE_DIR / document_id
    images_dir.mkdir(parents=True, exist_ok=True)

    log.info(f"Ingesting '{file_path.name}' (id={document_id})")

    raw_elements = _partition_file(file_path, str(images_dir))
    log.info(f"  Raw elements: {len(raw_elements)} | types: {_count_types(raw_elements)}")

    chunks_raw = chunk_by_title(
        raw_elements,
        max_characters=MAX_CHUNK_CHARACTERS,
        combine_text_under_n_chars=0,
        new_after_n_chars=2500,
    )
    log.info(f"  Chunks: {len(chunks_raw)}")

    chunks, manifest = _build_chunks(chunks_raw, document_id, file_path.name, images_dir)

    stats = {
        "total_chunks": len(chunks),
        "total_images": sum(len(c["image_paths"]) for c in chunks),
        "total_tables": sum(1 for c in chunks if c["has_table"]),
    }
    result = {
        "document_id": document_id,
        "filename":    file_path.name,
        "chunks":      chunks,
        "manifest":    manifest,
        "stats":       stats,
    }
    manifest_path = images_dir / "manifest.json"
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)
    log.info(f"  Manifest saved → {manifest_path}")
    return result


def _partition_file(file_path: Path, images_dir: str) -> list:
    if UNSTRUCTURED_API_KEY:
        return _partition_via_api(file_path, images_dir)
    return _partition_local(file_path, images_dir)


def _partition_via_api(file_path: Path, images_dir: str) -> list:
    from unstructured.partition.api import partition_via_api
    log.info("  Using Unstructured API")
    elements = partition_via_api(
        filename=str(file_path),
        api_key=UNSTRUCTURED_API_KEY,
        api_url=UNSTRUCTURED_API_URL,
        strategy="hi_res",
        extract_images_in_pdf=True,
        infer_table_structure=True,
    )
    _save_api_images(elements, Path(images_dir))
    return elements


def _partition_local(file_path: Path, images_dir: str) -> list:
    from unstructured.partition.pdf  import partition_pdf
    from unstructured.partition.docx import partition_docx
    from unstructured.partition.text import partition_text
    ext = file_path.suffix.lower()

    if ext == ".pdf":
        # Always try hi_res first — it gives proper Title elements + image extraction
        try:
            log.info("  Trying hi_res strategy…")
            elements = partition_pdf(
                filename=str(file_path),
                strategy="hi_res",
                infer_table_structure=True,
                extract_images_in_pdf=True,
                extract_image_block_output_dir=images_dir,
            )
            log.info(f"  hi_res succeeded — {_count_types(elements)}")
            return elements
        except Exception as e:
            log.warning(f"  hi_res failed ({e}) — falling back to fast mode")

        # Fast fallback
        try:
            elements = partition_pdf(
                filename=str(file_path),
                strategy="fast",
                infer_table_structure=True,
            )
            elements = _promote_headings(elements)
            log.info(f"  fast mode — {_count_types(elements)}")
            return elements
        except Exception as e:
            raise RuntimeError(f"PDF partitioning failed: {e}")

    elif ext in (".docx", ".doc"):
        elements = partition_docx(
            filename=str(file_path),
            infer_table_structure=True,
            extract_image_block_output_dir=images_dir,
        )
        return elements

    elif ext == ".txt":
        elements = partition_text(filename=str(file_path))
        return _promote_headings(elements)

    raise ValueError(f"Unsupported: {ext}")


def _promote_headings(elements: list) -> list:
    result = []
    for i, el in enumerate(elements):
        text = (el.text or "").strip()
        if (
            isinstance(el, (Text, NarrativeText))
            and 2 <= len(text) <= 80
            and not text.endswith((".", ",", ";"))
            and (text[0].isupper() or text[0].isdigit())
            and "\n" not in text
            and i + 1 < len(elements)
            and len((elements[i+1].text or "")) > len(text)
        ):
            el.__class__ = Title
        result.append(el)
    return result


def _save_api_images(elements, images_dir: Path):
    saved = 0
    for el in elements:
        try:
            b64 = getattr(el.metadata, "image_base64", None)
            if b64:
                p = images_dir / f"image_{saved:04d}.jpg"
                with open(p, "wb") as f:
                    f.write(base64.b64decode(b64))
                el.metadata.image_path = str(p)
                saved += 1
        except Exception:
            pass
    if saved:
        log.info(f"  Saved {saved} API images")


def _count_types(elements) -> str:
    from collections import Counter
    c = Counter(type(e).__name__ for e in elements)
    return dict(c)


# ── Chunk building ────────────────────────────────────────────────────────────

def _clean_title(title: str) -> str:
    title = title.strip()
    title = re.sub(r'[;:]+$', '', title).strip()
    title = re.sub(r'\s+', ' ', title)
    return title


def _build_chunks(chunks_raw, document_id, filename, images_dir):
    chunks, manifest = [], []
    title_counts: dict = {}

    for idx, element in enumerate(chunks_raw):
        chunk_id      = f"{document_id}_chunk_{idx:04d}"
        section_title = _clean_title(_extract_title(element, idx))

        if section_title in title_counts:
            title_counts[section_title] += 1
            section_title = f"{section_title} ({title_counts[section_title]})"
        else:
            title_counts[section_title] = 0

        page_number  = _extract_page(element)
        element_type = _classify_element(element)
        has_table    = _has_table(element)
        table_html   = _collect_table_html(element)
        image_paths  = _collect_images(element, images_dir, chunk_id)

        # OCR every image and append to searchable text
        ocr_texts = []
        for img_path in image_paths:
            ocr = _ocr_image_file(img_path)
            if ocr:
                ocr_texts.append(ocr)

        base_text = element.text or ""
        full_text = base_text
        if ocr_texts:
            full_text = base_text + "\n\n[Image content: " + " | ".join(ocr_texts) + "]"
        if has_table and table_html:
            table_plain = re.sub(r"<[^>]+>", " ", table_html).strip()
            full_text = full_text + "\n\n[Table: " + table_plain + "]"

        chunks.append({
            "chunk_id":      chunk_id,
            "document_id":   document_id,
            "filename":      filename,
            "section_title": section_title,
            "page_number":   page_number,
            "chunk_index":   idx,
            "element_type":  element_type,
            "text":          full_text,
            "has_table":     has_table,
            "table_html":    table_html,
            "image_paths":   image_paths,
            "metadata":      _safe_metadata(element),
        })
        manifest.append({
            "chunk_id":      chunk_id,
            "section_title": section_title,
            "page_number":   page_number,
            "chunk_index":   idx,
            "element_type":  element_type,
        })
    return chunks, manifest


def _extract_title(element, fallback_idx: int) -> str:
    try:
        if element.metadata.section:
            return str(element.metadata.section).strip()
    except AttributeError:
        pass
    try:
        for sub in (element.metadata.orig_elements or []):
            if isinstance(sub, Title) and sub.text.strip():
                return sub.text.strip()
    except AttributeError:
        pass
    text = (element.text or "").strip()
    if text:
        first_line = text.split("\n")[0].strip()
        if (
            2 <= len(first_line) <= 60
            and not first_line.endswith((".", ",", ";", ":"))
            and (first_line[0].isupper() or first_line[0].isdigit())
        ):
            return first_line
    return f"Section {fallback_idx + 1}"


def _extract_page(element) -> Optional[int]:
    try:
        return element.metadata.page_number
    except AttributeError:
        pass
    try:
        for sub in (element.metadata.orig_elements or []):
            if hasattr(sub, "metadata") and sub.metadata.page_number:
                return sub.metadata.page_number
    except AttributeError:
        pass
    return None


def _classify_element(element) -> str:
    if isinstance(element, TableChunk): return "table"
    if isinstance(element, Image):      return "image"
    has_t = has_i = False
    try:
        for sub in (element.metadata.orig_elements or []):
            if isinstance(sub, Table): has_t = True
            if isinstance(sub, Image): has_i = True
    except AttributeError:
        pass
    if has_t and has_i: return "mixed"
    if has_t: return "table"
    if has_i: return "image"
    return "text"


def _has_table(element) -> bool:
    if isinstance(element, TableChunk): return True
    try:
        return any(isinstance(s, Table) for s in (element.metadata.orig_elements or []))
    except AttributeError:
        return False


def _collect_table_html(element) -> str:
    try:
        if element.metadata.text_as_html:
            return element.metadata.text_as_html
    except AttributeError:
        pass
    try:
        for sub in (element.metadata.orig_elements or []):
            if isinstance(sub, Table):
                try:
                    if sub.metadata.text_as_html:
                        return sub.metadata.text_as_html
                except AttributeError:
                    pass
    except AttributeError:
        pass
    return ""


def _collect_images(element, images_dir: Path, chunk_id: str) -> list:
    paths = []
    try:
        p = element.metadata.image_path
        if p and Path(p).resolve().exists():
            return [str(Path(p).resolve())]
    except AttributeError:
        pass
    try:
        for sub in (element.metadata.orig_elements or []):
            if isinstance(sub, Image):
                try:
                    p = sub.metadata.image_path
                    if p and Path(p).resolve().exists():
                        paths.append(str(Path(p).resolve()))
                except AttributeError:
                    pass
    except AttributeError:
        pass
    return paths


def _safe_metadata(element) -> dict:
    try:
        meta = element.metadata.to_dict()
    except AttributeError:
        return {}
    drop = {"languages", "orig_elements", "coordinates", "coordinate_system"}
    return {k: v for k, v in meta.items() if k not in drop and v is not None}


def _validate_file(file_path: Path):
    if not file_path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")
    if file_path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        raise ValueError(f"Unsupported type: {file_path.suffix}")
    if file_path.stat().st_size == 0:
        raise ValueError(f"File is empty: {file_path}")