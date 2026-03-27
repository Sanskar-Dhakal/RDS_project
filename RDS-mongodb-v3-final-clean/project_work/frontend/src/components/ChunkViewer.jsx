// ============================================================
// components/ChunkViewer.jsx
// Right panel (top half) — shows the full content of a section.
//
// When a chunk is selected (via sidebar click or search):
//   1. Fetches full chunk data from GET /chunk/:docId/:chunkId
//   2. Renders: section title → text → table (if any) → images (if any)
//
// Empty state: prompt to select a section
// Loading state: spinner
// Error state: error message
// ============================================================
import { useEffect, useState } from "react";
import { getChunk, getImageUrl } from "../api/client";

const BADGE_CLASS = {
  text:  "badge badge-text",
  table: "badge badge-table",
  image: "badge badge-image",
  mixed: "badge badge-mixed",
};

export default function ChunkViewer({ documentId, chunkItem }) {
  const [chunk,   setChunk]   = useState(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");

  // Fetch full chunk data whenever the selected chunk changes
  useEffect(() => {
    if (!documentId || !chunkItem) {
      setChunk(null);
      return;
    }
    setLoading(true);
    setError("");
    getChunk(documentId, chunkItem.chunk_id)
      .then(setChunk)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [documentId, chunkItem]);

  // ── Empty state ──
  if (!chunkItem) {
    return (
      <div style={{
        flex: 1, display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center",
        gap: 10, color: "var(--text-faint)",
        borderBottom: "1px solid var(--border-subtle)", background: "var(--bg-base)", overflow: "auto"
      }}>
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
        <p style={{ fontSize: 13 }}>Select a section from the sidebar</p>
        <p style={{ fontSize: 11 }}>Or use the search bar to find relevant sections</p>
      </div>
    );
  }

  // ── Loading state ──
  if (loading) {
    return (
      <div style={{
        flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
        gap: 10, color: "var(--text-muted)",
        borderBottom: "1px solid var(--border-subtle)", background: "var(--bg-base)"
      }}>
        <div className="spinner" />
        <span style={{ fontSize: 13 }}>Loading section...</span>
      </div>
    );
  }

  // ── Error state ──
  if (error) {
    return (
      <div style={{
        flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
        padding: 24, borderBottom: "1px solid var(--border-subtle)", background: "var(--bg-base)"
      }}>
        <p style={{
          fontSize: 13, color: "#fca5a5",
          background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)",
          padding: "10px 16px", borderRadius: "var(--radius)"
        }}>
          Error: {error}
        </p>
      </div>
    );
  }

  if (!chunk) return null;

  return (
    <div style={{ flex: 1, overflowY: "auto", background: "var(--bg-base)", borderBottom: "1px solid var(--border-subtle)" }}>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "24px 32px" }}>

        {/* ── Section header ── */}
        <div style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.3, marginBottom: 8 }}>
            {chunk.section_title}
          </h2>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "var(--text-faint)" }}>Page {chunk.page_number ?? "?"}</span>
            <span style={{ color: "var(--text-faint)" }}>·</span>
            <span style={{ fontSize: 12, color: "var(--text-faint)" }}>Chunk {chunk.chunk_index}</span>
            <span style={{ color: "var(--text-faint)" }}>·</span>
            <span className={BADGE_CLASS[chunk.element_type] || BADGE_CLASS.text}>
              {chunk.element_type}
            </span>
          </div>
        </div>

        <div className="divider" style={{ marginBottom: 20 }} />

        {/* ── Text content ── */}
        {chunk.text && (
          <p style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: 1.8, whiteSpace: "pre-wrap", marginBottom: 20 }}>
            {chunk.text}
          </p>
        )}

        {/* ── Table (rendered from HTML saved during ingestion) ── */}
        {chunk.has_table && chunk.table_html && (
          <div style={{ marginBottom: 20, borderRadius: "var(--radius)", border: "1px solid var(--border-subtle)", overflow: "hidden" }}>
            <div style={{
              padding: "7px 12px", background: "var(--bg-card)",
              borderBottom: "1px solid var(--border-subtle)",
              fontSize: 10, color: "var(--text-faint)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em"
            }}>
              Table
            </div>
            <div
              className="rendered-table"
              dangerouslySetInnerHTML={{ __html: chunk.table_html }}
            />
          </div>
        )}

        {/* ── Extracted images ── */}
        {chunk.image_urls && chunk.image_urls.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            {chunk.image_urls.map((url, i) => (
              <img
                key={i}
                src={getImageUrl(url)}
                alt={`Image ${i + 1} from ${chunk.section_title}`}
                style={{
                  maxWidth: "100%", maxHeight: 400,
                  borderRadius: "var(--radius)", border: "1px solid var(--border-subtle)",
                  objectFit: "contain", background: "var(--bg-card)"
                }}
              />
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
