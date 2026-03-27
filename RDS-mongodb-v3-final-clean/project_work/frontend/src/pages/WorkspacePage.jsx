// ============================================================
// WorkspacePage.jsx — 3-panel workspace with floating chat
// ============================================================
import { useState, useEffect, useCallback } from "react";
import { useParams, useLocation, useNavigate } from "react-router-dom";
import {
  getChunks, queryDocument, queryDocumentWithVision, getChunk,
  listDocuments, deleteDocument,
} from "../api/client";
import { useAuth }      from "../App";
import HistorySidebar   from "../components/HistorySidebar";
import SectionSidebar   from "../components/SectionSidebar";
import ChunkViewer      from "../components/ChunkViewer";
import SearchBar        from "../components/SearchBar";
import FloatingChat     from "../components/FloatingChat";

export default function WorkspacePage() {
  const { docId }        = useParams();
  const { state }        = useLocation();
  const navigate         = useNavigate();
  const { user, logout } = useAuth();

  const [doc,            setDoc]            = useState(state?.doc || null);
  const [history,        setHistory]        = useState([]);
  const [chunks,         setChunks]         = useState([]);
  const [activeChunk,    setActiveChunk]    = useState(null);
  const [highlightedIds, setHighlightedIds] = useState(new Set());
  const [sidebarVisible, setSidebarVisible] = useState(true);

  // Load document list for the history sidebar
  useEffect(() => {
    listDocuments().then(setHistory).catch(() => {});
  }, []);

  // Load chunks whenever docId changes
  useEffect(() => {
    if (!docId) return;
    setActiveChunk(null);
    setHighlightedIds(new Set());
    getChunks(docId).then((r) => setChunks(r.chunks || [])).catch(() => {});
  }, [docId]);

  const handleDelete = async (id) => {
    try {
      await deleteDocument(id);
      setHistory((prev) => prev.filter((d) => d.document_id !== id));
      if (id === docId) navigate("/");
    } catch (e) { console.error(e); }
  };

  // Used by the top SearchBar to highlight matching chunks in the sidebar
  const runQuery = useCallback(async (question) => {
    if (!docId || !question.trim()) return;

    let result;
    const hasImages = activeChunk?.image_paths?.length > 0;
    const hasTables = Boolean(activeChunk?.table_html);

    if (activeChunk && (hasImages || hasTables)) {
      result = await queryDocumentWithVision(
        docId, question, activeChunk.chunk_id,
        activeChunk.image_paths || [],
        activeChunk.table_html  || "",
      );
    } else {
      result = await queryDocument(docId, question);
    }

    const matchedIds = new Set(result.sources.map((s) => s.chunk_id));
    setHighlightedIds(matchedIds);

    if (result.sources.length > 0) {
      const firstMatch = chunks.find((c) => c.chunk_id === result.sources[0].chunk_id);
      if (firstMatch) setActiveChunk(firstMatch);
    }
  }, [docId, chunks, activeChunk]);

  return (
    <div style={{ display: "flex", height: "100vh", background: "var(--bg-base)", overflow: "hidden" }}>

      {/* Panel 1 — Document history */}
      <HistorySidebar
        history={history}
        activeDocId={docId}
        onSelectDoc={(d) => navigate(`/workspace/${d.document_id}`, { state: { doc: d } })}
        onNewDoc={() => navigate("/")}
        onDeleteDoc={handleDelete}
      />

      {/* Panel 2 — Section list */}
      {sidebarVisible && (
        <SectionSidebar
          chunks={chunks}
          activeChunkId={activeChunk?.chunk_id}
          highlightedIds={highlightedIds}
          onSelectChunk={setActiveChunk}
          filename={doc?.filename}
        />
      )}

      {/* Panel 3 — Chunk viewer */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>

        {/* Top bar */}
        <div style={{
          height: 52, flexShrink: 0, display: "flex", alignItems: "center",
          gap: 10, padding: "0 14px", borderBottom: "1px solid var(--border-subtle)",
          background: "var(--bg-panel)",
        }}>

          {/* Toggle section sidebar */}
          <button className="btn" style={{ padding: "6px 8px" }} title="Toggle sections"
            onClick={() => setSidebarVisible((v) => !v)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/>
            </svg>
          </button>

          {/* Search bar — highlights matching chunks */}
          <div style={{ flex: 1 }}>
            <SearchBar
              onSearch={runQuery}
              disabled={!docId}
              hasActiveImage={activeChunk?.image_paths?.length > 0 || Boolean(activeChunk?.table_html)}
            />
          </div>

          {/* Vision / table badge */}
          {(activeChunk?.image_paths?.length > 0 || activeChunk?.table_html) && (
            <div style={{
              fontSize: 11, padding: "3px 10px", borderRadius: 20, flexShrink: 0,
              background: "rgba(34,197,94,0.15)", color: "#4ade80",
              border: "1px solid rgba(34,197,94,0.3)",
            }}>
              {activeChunk?.image_paths?.length > 0 && activeChunk?.table_html
                ? "🖼 📊 Vision + Table"
                : activeChunk?.image_paths?.length > 0 ? "🖼 Vision ready"
                : "📊 Table ready"}
            </div>
          )}

          {/* Doc stats */}
          {doc && (
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              {[
                `${doc.stats?.total_chunks ?? chunks.length} chunks`,
                `${doc.stats?.total_images ?? 0} images`,
              ].map((label) => (
                <span key={label} style={{
                  fontSize: 11, padding: "3px 9px", borderRadius: 20,
                  background: "var(--bg-card)", color: "var(--text-muted)",
                  border: "1px solid var(--border-subtle)",
                }}>{label}</span>
              ))}
            </div>
          )}

          {/* User avatar + logout */}
          {user && (
            <div style={{ display: "flex", alignItems: "center", gap: 7, flexShrink: 0 }}>
              <div style={{
                width: 26, height: 26, borderRadius: "50%",
                background: "linear-gradient(135deg, var(--accent), #14b8a6)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 11, fontWeight: 700, color: "#fff",
              }}>
                {(user.username?.[0] ?? "?").toUpperCase()}
              </div>
              <button className="btn" style={{ padding: "4px 10px", fontSize: 11 }} onClick={logout}>
                Sign out
              </button>
            </div>
          )}
        </div>

        {/* Chunk content viewer */}
        <ChunkViewer documentId={docId} chunkItem={activeChunk} />
      </div>

      {/* Floating document-aware chat panel */}
      <FloatingChat
        documentId={docId}
        documentName={doc?.filename || doc?.original_name}
      />
    </div>
  );
}
