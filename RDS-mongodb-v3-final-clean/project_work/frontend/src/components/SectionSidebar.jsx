// ============================================================
// SectionSidebar.jsx
// Each chunk shown as a clearly separated card with:
//   - Bold section title on its own line
//   - Page number + type badge below
//   - Clear border and spacing between cards
//   - Highlighted card when search matches
// ============================================================
import { useEffect, useRef } from "react";

const BADGE_STYLE = {
  text:  { background: "rgba(99,102,241,0.12)", color: "#6366f1" },
  table: { background: "rgba(245,158,11,0.12)",  color: "#d97706" },
  image: { background: "rgba(34,197,94,0.12)",   color: "#16a34a" },
  mixed: { background: "rgba(20,184,166,0.12)",  color: "#0d9488" },
};

export default function SectionSidebar({ chunks, activeChunkId, highlightedIds, onSelectChunk, filename }) {
  const itemRefs = useRef({});

  useEffect(() => {
    if (highlightedIds.size === 0) return;
    const firstId = [...highlightedIds][0];
    itemRefs.current[firstId]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [highlightedIds]);

  return (
    <div style={{
      width: 260, flexShrink: 0,
      background: "var(--bg-panel)",
      borderRight: "1px solid var(--border-subtle)",
      display: "flex", flexDirection: "column", overflow: "hidden"
    }}>

      {/* ── Header ── */}
      <div style={{
        padding: "14px 16px 12px",
        borderBottom: "1px solid var(--border-subtle)",
        flexShrink: 0
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <span style={{
            fontSize: 10, fontWeight: 700, color: "var(--text-faint)",
            textTransform: "uppercase", letterSpacing: "0.1em"
          }}>
            Sections
          </span>
          <span style={{
            fontSize: 11, fontWeight: 600, color: "var(--text-faint)",
            background: "var(--bg-hover)", padding: "1px 8px",
            borderRadius: 20, border: "1px solid var(--border-subtle)"
          }}>
            {chunks.length}
          </span>
        </div>

        {filename && (
          <p style={{
            fontSize: 11, color: "var(--text-muted)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
          }}>
            {filename}
          </p>
        )}

        {highlightedIds.size > 0 && (
          <div style={{
            marginTop: 8, padding: "5px 10px", fontSize: 11, borderRadius: "var(--radius)",
            background: "var(--accent-bg)", border: "1px solid var(--accent-border)",
            color: "var(--accent-light)"
          }}>
            ✦ {highlightedIds.size} section{highlightedIds.size > 1 ? "s" : ""} matched
          </div>
        )}
      </div>

      {/* ── Chunk cards ── */}
      <div style={{ flex: 1, overflowY: "auto", padding: "10px 10px" }}>
        {chunks.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 120, gap: 8, color: "var(--text-faint)" }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
            <p style={{ fontSize: 11 }}>Loading sections...</p>
          </div>
        ) : (
          chunks.map((chunk, idx) => {
            const isActive    = activeChunkId === chunk.chunk_id;
            const isHighlight = highlightedIds.has(chunk.chunk_id);
            const badgeStyle  = BADGE_STYLE[chunk.element_type] || BADGE_STYLE.text;

            return (
              <div
                key={chunk.chunk_id}
                ref={(el) => (itemRefs.current[chunk.chunk_id] = el)}
                onClick={() => onSelectChunk(chunk)}
                style={{
                  // Each chunk is a clearly separated card
                  marginBottom: 6,
                  padding: "10px 12px",
                  borderRadius: "var(--radius-md)",
                  cursor: "pointer",
                  transition: "all 0.15s",
                  border: isActive
                    ? "1.5px solid var(--accent)"
                    : isHighlight
                      ? "1.5px solid var(--accent-border)"
                      : "1px solid var(--border-normal)",
                  background: isActive
                    ? "var(--accent-bg)"
                    : isHighlight
                      ? "rgba(108,99,255,0.04)"
                      : "var(--bg-panel)",
                  boxShadow: isActive
                    ? "0 2px 8px rgba(108,99,255,0.12)"
                    : "0 1px 3px rgba(0,0,0,0.05)",
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.background   = "var(--bg-hover)";
                    e.currentTarget.style.borderColor  = "var(--border-normal)";
                    e.currentTarget.style.boxShadow    = "0 2px 6px rgba(0,0,0,0.08)";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive && !isHighlight) {
                    e.currentTarget.style.background   = "var(--bg-panel)";
                    e.currentTarget.style.borderColor  = "var(--border-normal)";
                    e.currentTarget.style.boxShadow    = "0 1px 3px rgba(0,0,0,0.05)";
                  } else if (!isActive && isHighlight) {
                    e.currentTarget.style.background   = "rgba(108,99,255,0.04)";
                    e.currentTarget.style.borderColor  = "var(--accent-border)";
                  }
                }}
              >
                {/* Section title — bold, prominent, full width */}
                <p style={{
                  fontSize: 12,
                  fontWeight: isActive ? 700 : 600,
                  color: isActive ? "var(--accent)" : "var(--text-primary)",
                  lineHeight: 1.4,
                  marginBottom: 6,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}>
                  {isHighlight && (
                    <span style={{ color: "var(--accent)", marginRight: 4 }}>✦</span>
                  )}
                  {chunk.section_title}
                </p>

                {/* Divider line */}
                <div style={{ height: 1, background: "var(--border-subtle)", marginBottom: 6 }} />

                {/* Meta row: page + type badge */}
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{
                    fontSize: 10, fontWeight: 500,
                    color: "var(--text-faint)",
                    background: "var(--bg-hover)",
                    padding: "1px 6px", borderRadius: 4,
                    border: "1px solid var(--border-subtle)"
                  }}>
                    p.{chunk.page_number ?? "?"}
                  </span>
                  <span style={{
                    fontSize: 10, fontWeight: 600,
                    padding: "1px 7px", borderRadius: 20,
                    ...badgeStyle
                  }}>
                    {chunk.element_type || "text"}
                  </span>
                  {chunk.image_urls?.length > 0 && (
                    <span style={{ fontSize: 10, color: "#16a34a" }}>🖼 {chunk.image_urls.length}</span>
                  )}
                  {chunk.has_table && (
                    <span style={{ fontSize: 10, color: "#d97706" }}>📊</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
