// ============================================================
// HomePage.jsx — Welcome page with upload + document history
// ============================================================
import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { uploadDocument, uploadJsonChunks, listDocuments, deleteDocument } from "../api/client";
import { useAuth } from "../App";
import HistorySidebar from "../components/HistorySidebar";

export default function HomePage() {
  const navigate        = useNavigate();
  const { user, logout} = useAuth();

  const [dragging,   setDragging]   = useState(false);
  const [uploading,  setUploading]  = useState(false);
  const [uploadMode, setUploadMode] = useState("file");
  const [error,      setError]      = useState("");
  const [history,    setHistory]    = useState([]);

  const fileInputRef = useRef();
  const jsonInputRef = useRef();

  useEffect(() => {
    listDocuments().then(setHistory).catch(() => {});
  }, []);

  const handleFile = async (file) => {
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      let result;
      if (uploadMode === "json" || file.name.endsWith(".json")) {
        result = await uploadJsonChunks(file);
      } else {
        result = await uploadDocument(file);
      }
      setHistory((prev) => [result, ...prev.filter(d => d.document_id !== result.document_id)]);
      navigate(`/workspace/${result.document_id}`, { state: { doc: result } });
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (docId) => {
    try {
      await deleteDocument(docId);
      setHistory((prev) => prev.filter(d => d.document_id !== docId));
    } catch (e) {
      setError(e.message);
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files[0]);
  };

  return (
    <div style={{ display: "flex", height: "100vh", background: "var(--bg-base)" }}>

      <HistorySidebar
        history={history}
        activeDocId={null}
        onSelectDoc={(doc) => navigate(`/workspace/${doc.document_id}`, { state: { doc } })}
        onNewDoc={() => fileInputRef.current?.click()}
        onDeleteDoc={handleDelete}
      />

      <main style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

        {/* Top bar */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "flex-end",
          padding: "10px 20px", borderBottom: "1px solid var(--border-subtle)",
          background: "var(--bg-panel)", flexShrink: 0, gap: 10,
        }}>
          <Avatar user={user} />
          <span style={{ fontSize: 13, fontWeight: 500 }}>{user?.display_name || user?.username}</span>
          <RoleBadge role={user?.role} />
          <button className="btn" style={{ padding: "5px 12px", fontSize: 12 }} onClick={logout}>
            Sign out
          </button>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", alignItems: "center", padding: "40px 20px" }}>

          {/* Hero */}
          <div style={{ textAlign: "center", marginBottom: 36, maxWidth: 540 }}>
            <div style={{
              width: 64, height: 64, borderRadius: 20, margin: "0 auto 18px",
              background: "linear-gradient(135deg, var(--accent), #14b8a6)",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 10px 36px rgba(108,99,255,0.28)",
            }}>
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>
              </svg>
            </div>
            <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 10, lineHeight: 1.2 }}>
              Hello, {user?.display_name || user?.username} 👋
            </h1>
            <p style={{ fontSize: 14, color: "var(--text-muted)", lineHeight: 1.75 }}>
              Upload a document and start a conversation. Your chats are saved automatically.
            </p>
          </div>

          {/* Mode toggle — only 2 modes now */}
          <div style={{ display: "flex", gap: 8, marginBottom: 12, width: "100%", maxWidth: 500 }}>
            {[
              { key: "file", label: "📄 Document"   },
              { key: "json", label: "📋 JSON Chunks" },
            ].map((m) => (
              <button key={m.key}
                className={`btn ${uploadMode === m.key ? "btn-accent" : ""}`}
                style={{ flex: 1, justifyContent: "center", fontSize: 12 }}
                onClick={() => { setUploadMode(m.key); setError(""); }}
              >{m.label}</button>
            ))}
          </div>

          <p style={{ fontSize: 12, color: "var(--text-faint)", marginBottom: 14, maxWidth: 500, textAlign: "center" }}>
            {uploadMode === "file"
              ? "Auto-detects headings and splits into sections. Best for structured PDFs."
              : "Use sample_document_chunks.json to manually define exact chunk titles. Best when auto-detection fails."}
          </p>

          {/* Hidden inputs */}
          <input ref={fileInputRef} type="file" accept=".pdf,.docx,.doc,.txt" style={{ display: "none" }} onChange={(e) => handleFile(e.target.files[0])} />
          <input ref={jsonInputRef} type="file" accept=".json"               style={{ display: "none" }} onChange={(e) => handleFile(e.target.files[0])} />

          {/* Drop zone */}
          <div
            onClick={() => { if (!uploading) (uploadMode === "json" ? jsonInputRef : fileInputRef).current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            style={{
              width: "100%", maxWidth: 500,
              border: `2px dashed ${dragging ? "var(--accent)" : "var(--border-normal)"}`,
              borderRadius: "var(--radius-lg)", padding: "44px 32px",
              textAlign: "center", cursor: uploading ? "default" : "pointer",
              background: dragging ? "var(--accent-bg)" : "var(--bg-panel)",
              transition: "all 0.2s",
            }}
          >
            {uploading ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                <div className="spinner" style={{ width: 32, height: 32, borderWidth: 3 }} />
                <p style={{ fontWeight: 500 }}>Processing document…</p>
                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Chunking, embedding, indexing — 1–2 min</p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                <UploadIcon mode={uploadMode} />
                <p style={{ fontWeight: 600, fontSize: 15 }}>
                  {uploadMode === "json" ? "Drop your JSON file here" : "Drop your document here"}
                </p>
                <p style={{ color: "var(--text-muted)", fontSize: 13 }}>or click to browse</p>
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  {(uploadMode === "json" ? [".json"] : ["PDF", "DOCX", "TXT"]).map((t) => (
                    <span key={t} style={{
                      fontSize: 11, padding: "2px 9px", borderRadius: 20,
                      background: uploadMode === "json" ? "var(--accent-bg)" : "var(--bg-card)",
                      color: uploadMode === "json" ? "var(--accent)" : "var(--text-muted)",
                      border: `1px solid ${uploadMode === "json" ? "var(--accent-border)" : "var(--border-subtle)"}`,
                    }}>{t}</span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {error && (
            <div style={{
              marginTop: 12, padding: "10px 16px", maxWidth: 500, width: "100%",
              background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)",
              borderRadius: "var(--radius)", fontSize: 13, color: "#fca5a5",
            }}>⚠ {error}</div>
          )}

          {/* Feature cards */}
          <div style={{ display: "flex", gap: 12, marginTop: 40, flexWrap: "wrap", justifyContent: "center", maxWidth: 540 }}>
            {[
              { icon: "🧩", title: "Title-based chunking", desc: "Sections split by headings"    },
              { icon: "📋", title: "Manual JSON format",   desc: "Define exact chunks yourself"  },
              { icon: "💬", title: "Chat history saved",   desc: "Stored in MongoDB per user"    },
              { icon: "🖼️", title: "Images & tables",     desc: "Visuals embedded in AI answers" },
            ].map((f) => (
              <div key={f.title} style={{
                flex: "1 1 120px", padding: 14, textAlign: "center",
                background: "var(--bg-panel)", border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-md)",
              }}>
                <div style={{ fontSize: 18, marginBottom: 5 }}>{f.icon}</div>
                <p style={{ fontSize: 12, fontWeight: 600, marginBottom: 2 }}>{f.title}</p>
                <p style={{ fontSize: 11, color: "var(--text-faint)" }}>{f.desc}</p>
              </div>
            ))}
          </div>

        </div>
      </main>
    </div>
  );
}

function Avatar({ user }) {
  return (
    <div style={{
      width: 30, height: 30, borderRadius: "50%",
      background: "linear-gradient(135deg, var(--accent), #14b8a6)",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: 12, fontWeight: 700, color: "#fff",
    }}>
      {(user?.username?.[0] ?? "?").toUpperCase()}
    </div>
  );
}

function RoleBadge({ role }) {
  const colors = {
    admin: { bg: "rgba(239,68,68,0.1)", color: "#ef4444", border: "rgba(239,68,68,0.2)" },
    user:  { bg: "var(--accent-bg)",    color: "var(--accent)", border: "var(--accent-border)" },
  };
  const c = colors[role] || colors.user;
  return (
    <span style={{
      fontSize: 10, padding: "2px 7px", borderRadius: 20,
      background: c.bg, color: c.color, border: `1px solid ${c.border}`,
    }}>
      {role || "user"}
    </span>
  );
}

function UploadIcon({ mode }) {
  return (
    <div style={{
      width: 48, height: 48, borderRadius: 14,
      background: "var(--bg-card)", display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      {mode === "json"
        ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent-light)" strokeWidth="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>
        : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent-light)" strokeWidth="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
      }
    </div>
  );
}