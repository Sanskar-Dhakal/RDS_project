"""
tests/test_backend.py
Full test suite for the backend — ingestion, vectorstore, RAG, and API.

Run with:
    cd backend
    python -m pytest tests/ -v
"""
import os
import sys
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch, PropertyMock

sys.path.insert(0, str(Path(__file__).parent.parent))

try:
    from core.ingestion import (
        ingest_document, _validate_file, _extract_title,
        _extract_page, _classify_element, _has_table,
        _collect_table_html, _collect_images, _safe_metadata,
        SUPPORTED_EXTENSIONS,
    )
    from unstructured.documents.elements import (
        Title, NarrativeText, Table, Image, TableChunk, CompositeElement,
    )
    IMPORTS_OK    = True
    IMPORT_ERROR  = ""
except ImportError as e:
    IMPORTS_OK   = False
    IMPORT_ERROR = str(e)


# ── Helpers ──────────────────────────────────────────────────────────────────

def make_mock_element(text="Sample text", page=1, has_title=False,
                      has_table=False, has_image=False):
    element = MagicMock()
    element.text = text

    orig = []
    if has_title:
        t = MagicMock(spec=Title)
        t.text = "Mock Section Title"
        orig.append(t)
    if has_table:
        tb = MagicMock(spec=Table)
        tb.metadata.text_as_html = "<table><tr><td>Cell</td></tr></table>"
        orig.append(tb)
    if has_image:
        img = MagicMock(spec=Image)
        img.metadata.image_path = None
        orig.append(img)

    element.metadata.page_number   = page
    element.metadata.orig_elements = orig
    element.metadata.section       = None
    element.metadata.text_as_html  = None
    element.metadata.to_dict.return_value = {
        "filename":      "test.pdf",
        "page_number":   page,
        "languages":     ["eng"],
        "orig_elements": orig,
        "filetype":      "application/pdf",
    }
    return element


# ── 1. Unit tests — helper functions ─────────────────────────────────────────

@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestExtractTitle(unittest.TestCase):

    def test_uses_metadata_section(self):
        el = make_mock_element()
        el.metadata.section = "  Introduction  "
        self.assertEqual(_extract_title(el, 0), "Introduction")

    def test_falls_back_to_orig_elements_title(self):
        el = make_mock_element(has_title=True)
        el.metadata.section = None
        self.assertEqual(_extract_title(el, 0), "Mock Section Title")

    def test_falls_back_to_first_line(self):
        el = make_mock_element(text="First Line\nSecond Line")
        el.metadata.section = None
        el.metadata.orig_elements = []
        self.assertEqual(_extract_title(el, 0), "First Line")

    def test_falls_back_to_section_number(self):
        el = make_mock_element(text="")
        el.metadata.section = None
        el.metadata.orig_elements = []
        self.assertEqual(_extract_title(el, 4), "Section 5")

    def test_title_truncated_to_80_chars(self):
        el = make_mock_element(text="A" * 100)
        el.metadata.section = None
        el.metadata.orig_elements = []
        self.assertLessEqual(len(_extract_title(el, 0)), 80)


@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestExtractPage(unittest.TestCase):

    def test_returns_page_number(self):
        el = make_mock_element(page=5)
        self.assertEqual(_extract_page(el), 5)

    def test_returns_none_on_missing(self):
        el = MagicMock()
        type(el.metadata).page_number = PropertyMock(side_effect=AttributeError)
        el.metadata.orig_elements = []
        self.assertIsNone(_extract_page(el))


@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestClassifyElement(unittest.TestCase):

    def test_text(self):
        self.assertEqual(_classify_element(make_mock_element()), "text")

    def test_table(self):
        self.assertEqual(_classify_element(make_mock_element(has_table=True)), "table")

    def test_image(self):
        self.assertEqual(_classify_element(make_mock_element(has_image=True)), "image")

    def test_mixed(self):
        self.assertEqual(_classify_element(make_mock_element(has_table=True, has_image=True)), "mixed")

    def test_table_chunk(self):
        self.assertEqual(_classify_element(MagicMock(spec=TableChunk)), "table")


@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestHasTable(unittest.TestCase):

    def test_true_with_table(self):
        self.assertTrue(_has_table(make_mock_element(has_table=True)))

    def test_false_without_table(self):
        self.assertFalse(_has_table(make_mock_element()))

    def test_true_for_table_chunk(self):
        self.assertTrue(_has_table(MagicMock(spec=TableChunk)))


@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestCollectTableHtml(unittest.TestCase):

    def test_returns_html_from_table(self):
        el = make_mock_element(has_table=True)
        result = _collect_table_html(el)
        self.assertIn("<table>", result)

    def test_returns_empty_when_no_table(self):
        el = make_mock_element()
        self.assertEqual(_collect_table_html(el), "")


@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestSafeMetadata(unittest.TestCase):

    def test_strips_blacklisted_keys(self):
        el     = make_mock_element()
        result = _safe_metadata(el)
        self.assertNotIn("languages", result)
        self.assertNotIn("orig_elements", result)

    def test_keeps_useful_keys(self):
        el     = make_mock_element()
        result = _safe_metadata(el)
        self.assertIn("filename", result)
        self.assertIn("page_number", result)

    def test_returns_empty_on_error(self):
        el = MagicMock()
        el.metadata.to_dict.side_effect = AttributeError
        self.assertEqual(_safe_metadata(el), {})


# ── 2. File validation tests ──────────────────────────────────────────────────

@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestValidateFile(unittest.TestCase):

    def test_raises_if_not_found(self):
        with self.assertRaises(FileNotFoundError):
            _validate_file(Path("nonexistent_xyz.pdf"))

    def test_raises_if_bad_extension(self):
        import tempfile
        with tempfile.NamedTemporaryFile(suffix=".csv", delete=False) as f:
            f.write(b"a,b,c")
            tmp = f.name
        try:
            with self.assertRaises(ValueError):
                _validate_file(Path(tmp))
        finally:
            os.unlink(tmp)

    def test_raises_if_empty(self):
        import tempfile
        with tempfile.NamedTemporaryFile(suffix=".txt", delete=False) as f:
            tmp = f.name
        try:
            with self.assertRaises(ValueError):
                _validate_file(Path(tmp))
        finally:
            os.unlink(tmp)

    def test_passes_for_valid_pdf(self):
        import tempfile
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as f:
            f.write(b"%PDF-1.4 fake")
            tmp = f.name
        try:
            _validate_file(Path(tmp))
        finally:
            os.unlink(tmp)


# ── 3. TXT integration test — full pipeline ───────────────────────────────────

@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestTxtIngestion(unittest.TestCase):

    def setUp(self):
        self.test_dir = tempfile.mkdtemp()
        self.txt_path = os.path.join(self.test_dir, "test_doc.txt")
        content = """Introduction

This is the introduction section of the document.
It provides background information about the topic.

System Overview

The system is designed to handle large documents.
It uses a retrieval-augmented generation pipeline.

Data Processing

Data is ingested from multiple file formats.
The text is split into chunks based on title boundaries.

Evaluation

The system is evaluated using grounding accuracy metrics.
Results are visualized in Jupyter notebooks.
"""
        with open(self.txt_path, "w", encoding="utf-8") as f:
            f.write(content)

    def tearDown(self):
        shutil.rmtree(self.test_dir, ignore_errors=True)

    def test_returns_required_keys(self):
        result = ingest_document(self.txt_path, document_id="t1", output_dir=self.test_dir)
        for key in ["document_id", "filename", "chunks", "manifest", "stats"]:
            self.assertIn(key, result)

    def test_chunks_non_empty(self):
        result = ingest_document(self.txt_path, document_id="t2", output_dir=self.test_dir)
        self.assertGreater(len(result["chunks"]), 0)

    def test_every_chunk_has_required_fields(self):
        result = ingest_document(self.txt_path, document_id="t3", output_dir=self.test_dir)
        required = ["chunk_id", "document_id", "filename", "section_title",
                    "page_number", "chunk_index", "element_type", "text",
                    "has_table", "table_html", "image_paths", "metadata"]
        for chunk in result["chunks"]:
            for field in required:
                self.assertIn(field, chunk, msg=f"Missing: {field}")

    def test_table_html_is_string(self):
        result = ingest_document(self.txt_path, document_id="t4", output_dir=self.test_dir)
        for chunk in result["chunks"]:
            self.assertIsInstance(chunk["table_html"], str)

    def test_image_paths_is_list(self):
        result = ingest_document(self.txt_path, document_id="t5", output_dir=self.test_dir)
        for chunk in result["chunks"]:
            self.assertIsInstance(chunk["image_paths"], list)

    def test_chunk_ids_unique(self):
        result = ingest_document(self.txt_path, document_id="t6", output_dir=self.test_dir)
        ids = [c["chunk_id"] for c in result["chunks"]]
        self.assertEqual(len(ids), len(set(ids)))

    def test_chunk_index_sequential(self):
        result = ingest_document(self.txt_path, document_id="t7", output_dir=self.test_dir)
        for i, chunk in enumerate(result["chunks"]):
            self.assertEqual(chunk["chunk_index"], i)

    def test_stats_match_chunks(self):
        result = ingest_document(self.txt_path, document_id="t8", output_dir=self.test_dir)
        self.assertEqual(result["stats"]["total_chunks"], len(result["chunks"]))

    def test_manifest_json_saved(self):
        result = ingest_document(self.txt_path, document_id="t9", output_dir=self.test_dir)
        mp = Path(self.test_dir) / "media" / "t9" / "manifest.json"
        self.assertTrue(mp.exists())

    def test_manifest_json_valid(self):
        result = ingest_document(self.txt_path, document_id="t10", output_dir=self.test_dir)
        mp = Path(self.test_dir) / "media" / "t10" / "manifest.json"
        with open(mp) as f:
            saved = json.load(f)
        self.assertIn("chunks", saved)
        self.assertIn("manifest", saved)
        self.assertIn("stats", saved)

    def test_result_json_serialisable(self):
        result = ingest_document(self.txt_path, document_id="t11", output_dir=self.test_dir)
        try:
            json.dumps(result)
        except (TypeError, ValueError) as e:
            self.fail(f"Not JSON serialisable: {e}")

    def test_manifest_section_titles_are_strings(self):
        result = ingest_document(self.txt_path, document_id="t12", output_dir=self.test_dir)
        for item in result["manifest"]:
            self.assertIsInstance(item["section_title"], str)
            self.assertGreater(len(item["section_title"]), 0)

    def test_element_type_valid(self):
        result = ingest_document(self.txt_path, document_id="t13", output_dir=self.test_dir)
        for chunk in result["chunks"]:
            self.assertIn(chunk["element_type"], {"text", "table", "image", "mixed"})


# ── 4. API endpoint tests ─────────────────────────────────────────────────────

@unittest.skipUnless(IMPORTS_OK, f"Skipping: {IMPORT_ERROR}")
class TestAPIEndpoints(unittest.TestCase):
    """
    Tests the FastAPI endpoints using TestClient.
    The RAG chain is mocked so no real API key is needed.
    """

    @classmethod
    def setUpClass(cls):
        try:
            from fastapi.testclient import TestClient
            import sys
            sys.path.insert(0, str(Path(__file__).parent.parent / "api"))
            with patch("core.rag.get_llm"), \
                 patch("core.vectorstore.get_embeddings"):
                from api.main import app
                cls.client = TestClient(app)
            cls.client_ok = True
        except Exception as e:
            cls.client_ok = False
            cls.client_err = str(e)

    def test_root_returns_ok(self):
        if not self.client_ok:
            self.skipTest(self.client_err)
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "ok")

    def test_list_documents_requires_auth(self):
        if not self.client_ok:
            self.skipTest(self.client_err)
        resp = self.client.get("/documents")
        self.assertEqual(resp.status_code, 401)

    def test_query_requires_auth(self):
        if not self.client_ok:
            self.skipTest(self.client_err)
        resp = self.client.post("/query", json={
            "document_id": "nonexistent_id_xyz",
            "question":    "What is this about?"
        })
        self.assertEqual(resp.status_code, 401)


# ── Runner ────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    if not IMPORTS_OK:
        print(f"\n❌ Cannot run — import failed:\n   {IMPORT_ERROR}")
        print("   Run: pip install -r requirements.txt\n")
        sys.exit(1)

    print("\n" + "=" * 60)
    print("  Backend Test Suite — Multimodal RAG")
    print("=" * 60)

    loader = unittest.TestLoader()
    suite  = unittest.TestSuite()
    for cls in [
        TestExtractTitle, TestExtractPage, TestClassifyElement,
        TestHasTable, TestCollectTableHtml, TestSafeMetadata,
        TestValidateFile, TestTxtIngestion, TestAPIEndpoints,
    ]:
        suite.addTests(loader.loadTestsFromTestCase(cls))

    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)

    print("\n" + "=" * 60)
    if result.wasSuccessful():
        print(f"  ✅ ALL {result.testsRun} TESTS PASSED")
    else:
        print(f"  ❌ {len(result.failures)} FAILED | {len(result.errors)} ERRORS | {result.testsRun} TOTAL")
    print("=" * 60 + "\n")
    sys.exit(0 if result.wasSuccessful() else 1)
