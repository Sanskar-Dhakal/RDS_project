// ============================================================
// components/HistorySidebar.jsx
// Left navigation panel with document history + delete button.
// ============================================================
import { useState } from "react";

export default function HistorySidebar({ history, activeDocId, onSelectDoc, onNewDoc, onDeleteDoc }) {
  const [hoveredId,    setHoveredId]    = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);
  const [deletingId,   setDeletingId]   = useState(null);

  const handleDeleteClick = (e, docId) => {
    e.stopPropagation();
    setConfirmingId(docId);
  };

  const handleConfirmDelete = async (e, docId) => {
    e.stopPropagation();
    setDeletingId(docId);
    setConfirmingId(null);
    try {
      await onDeleteDoc(docId);
    } finally {
      setDeletingId(null);
    }
  };

  const handleCancelDelete = (e) => {
    e.stopPropagation();
    setConfirmingId(null);
  };

  return (
    <aside style={{
      width: 220, flexShrink: 0,
      background: "var(--bg-panel)", borderRight: "1px solid var(--border-subtle)",
      display: "flex", flexDirection: "column", overflow: "hidden",
    }}>

      {/* Logo + New document button */}
      <div style={{ padding: "16px 12px 14px", borderBottom: "1px solid var(--border-subtle)", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
          <div style={{
            width: 26, height: 26, borderRadius: 7, background: "var(--accent)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
          </div>
          <span style={{ fontSize: 13, fontWeight: 600 }}>RAG Chat</span>
        </div>

        <button
          className="btn"
          style={{ width: "100%", justifyContent: "center", fontSize: 12, padding: "7px 12px" }}
          onClick={onNewDoc}
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5"  y1="12" x2="19" y2="12" />
          </svg>
          New document
        </button>
      </div>

      {/* Section label */}
      <div style={{ padding: "10px 14px 6px", flexShrink: 0 }}>
        <p style={{ fontSize: 10, fontWeight: 600, color: "var(--text-faint)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          History
        </p>
      </div>

      {/* Document list */}
      <div style={{ flex: 1, overflowY: "auto", padding: "0 6px 12px" }}>
        {history.length === 0 ? (
          <p style={{ fontSize: 11, color: "var(--text-faint)", textAlign: "center", marginTop: 20, padding: "0 8px" }}>
            No documents yet
          </p>
        ) : (
          history.map((doc) => {
            const isActive     = doc.document_id === activeDocId;
            const isHovered    = hoveredId === doc.document_id;
            const isConfirming = confirmingId === doc.document_id;
            const isDeleting   = deletingId === doc.document_id;

            return (
              <div
                key={doc.document_id}
                onClick={() => !isConfirming && !isDeleting && onSelectDoc(doc)}
                onMouseEnter={() => setHoveredId(doc.document_id)}
                onMouseLeave={() => { setHoveredId(null); setConfirmingId(null); }}
                style={{
                  padding: "9px 8px 9px 10px",
                  borderRadius: "var(--radius)",
                  cursor: isDeleting ? "default" : "pointer",
                  marginBottom: 1,
                  transition: "all 0.15s",
                  border: `1px solid ${isActive ? "var(--accent-border)" : isHovered ? "var(--border-subtle)" : "transparent"}`,
                  background: isActive ? "var(--accent-bg)" : isHovered ? "var(--bg-hover)" : "transparent",
                  opacity: isDeleting ? 0.4 : 1,
                  position: "relative",
                }}
              >
                {isConfirming ? (
                  /* Confirm delete UI */
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0, lineHeight: 1.4 }}>
                      Delete this document?
                    </p>
                    <div style={{ display: "flex", gap: 5 }}>
                      <button
                        onClick={(e) => handleConfirmDelete(e, doc.document_id)}
                        style={{
                          flex: 1, fontSize: 11, padding: "4px 0", borderRadius: 5, cursor: "pointer",
                          background: "rgba(239,68,68,0.15)", color: "#ef4444",
                          border: "1px solid rgba(239,68,68,0.3)", fontWeight: 500,
                        }}
                      >
                        Delete
                      </button>
                      <button
                        onClick={handleCancelDelete}
                        style={{
                          flex: 1, fontSize: 11, padding: "4px 0", borderRadius: 5, cursor: "pointer",
                          background: "var(--bg-card)", color: "var(--text-muted)",
                          border: "1px solid var(--border-subtle)",
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Normal row */
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 4 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      {/* Filename */}
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 7 }}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                          stroke={isActive ? "var(--accent-light)" : "var(--text-faint)"}
                          strokeWidth="2" style={{ marginTop: 1, flexShrink: 0 }}>
                          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                        </svg>
                        <span style={{
                          fontSize: 12, fontWeight: isActive ? 500 : 400,
                          color: isActive ? "var(--text-primary)" : "var(--text-muted)",
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                          minWidth: 0,
                        }}>
                          {doc.original_name || doc.filename}
                        </span>
                      </div>
                      {/* Stats */}
                      <p style={{ fontSize: 10, color: "var(--text-faint)", marginTop: 3, paddingLeft: 19 }}>
                        {doc.stats?.total_chunks ?? 0} sections · {doc.stats?.total_images ?? 0} img
                      </p>
                    </div>

                    {/* Delete icon — appears on hover */}
                    {(isHovered || isActive) && !isDeleting && (
                      <button
                        title="Delete document"
                        onClick={(e) => handleDeleteClick(e, doc.document_id)}
                        style={{
                          flexShrink: 0, width: 22, height: 22, borderRadius: 5,
                          background: "transparent", border: "none", cursor: "pointer",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          color: "var(--text-faint)", padding: 0, marginTop: 1,
                          transition: "color 0.15s, background 0.15s",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.color       = "#ef4444";
                          e.currentTarget.style.background  = "rgba(239,68,68,0.1)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color       = "var(--text-faint)";
                          e.currentTarget.style.background  = "transparent";
                        }}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <polyline points="3 6 5 6 21 6"/>
                          <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
                          <path d="M10 11v6M14 11v6"/>
                          <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/>
                        </svg>
                      </button>
                    )}

                    {/* Spinner while deleting */}
                    {isDeleting && (
                      <div style={{ flexShrink: 0, marginTop: 2 }}>
                        <div style={{
                          width: 14, height: 14, borderRadius: "50%",
                          border: "2px solid var(--border-subtle)",
                          borderTopColor: "var(--accent)",
                          animation: "spin 0.7s linear infinite",
                        }} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}