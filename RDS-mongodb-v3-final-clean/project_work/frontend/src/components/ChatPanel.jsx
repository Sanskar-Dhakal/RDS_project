import { useState, useRef, useEffect } from "react";
import { getImageUrl } from "../api/client";

export default function ChatPanel({ documentId, messages, setMessages, chunks, onHighlight, onSelectChunk, runQuery }) {
  const [input,   setInput]   = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef();

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = async () => {
    const q = input.trim();
    if (!q || !documentId || loading) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setLoading(true);
    try { await runQuery(q); }
    catch (e) { setMessages((prev) => [...prev, { role: "ai", text: `Error: ${e.message}`, isError: true }]); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ height: 300, display: "flex", flexDirection: "column", background: "var(--bg-panel)", flexShrink: 0 }}>
      <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
        {messages.map((msg, i) => <MessageBubble key={i} msg={msg} />)}
        {loading && (
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <AiAvatar />
            <div style={{ padding: "12px 14px", background: "var(--bg-card)", border: "1px solid var(--border-subtle)", borderRadius: "14px 14px 14px 4px", display: "flex", gap: 4 }}>
              <div className="dot"/><div className="dot"/><div className="dot"/>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
      <div style={{ padding: "10px 14px", borderTop: "1px solid var(--border-subtle)", display: "flex", gap: 8, alignItems: "flex-end", flexShrink: 0 }}>
        <textarea rows={1} value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          disabled={!documentId || loading}
          placeholder={documentId ? "Ask a question — images appear in the answer..." : "Upload a document first"}
          style={{ flex: 1, resize: "none", height: 38, paddingTop: 9 }}
        />
        <button className="btn btn-accent" onClick={send}
          disabled={!documentId || loading || !input.trim()}
          style={{ height: 38, padding: "0 14px", flexShrink: 0 }}>
          {loading
            ? <div className="spinner" style={{ width: 13, height: 13 }} />
            : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
          }
        </button>
      </div>
    </div>
  );
}

function AiAvatar() {
  return (
    <div style={{ width: 24, height: 24, borderRadius: 6, background: "var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>
    </div>
  );
}

function MessageBubble({ msg }) {
  const isUser = msg.role === "user";
  return (
    <div style={{ display: "flex", justifyContent: isUser ? "flex-end" : "flex-start", gap: 8, alignItems: "flex-start" }}>
      {!isUser && <AiAvatar />}
      <div style={{ maxWidth: "75%", minWidth: 0 }}>
        <div style={{
          padding: "10px 14px",
          borderRadius: isUser ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
          background: isUser ? "var(--accent)" : msg.isError ? "rgba(239,68,68,0.1)" : "var(--bg-card)",
          border: `1px solid ${msg.isError ? "rgba(239,68,68,0.3)" : "var(--border-subtle)"}`,
          color: isUser ? "#fff" : msg.isError ? "#fca5a5" : "var(--text-primary)",
          fontSize: 13, lineHeight: 1.6, wordBreak: "break-word"
        }}>
          {msg.text}
        </div>

        {/* Vision / Table badge */}
        {(msg.usedVision || msg.usedTable) && (
          <div style={{ marginTop: 6, fontSize: 10, color: "#4ade80", display: "flex", alignItems: "center", gap: 4 }}>
            {msg.usedVision && msg.usedTable
              ? <><span>🖼 📊</span> AI read the image and table to answer this</>
              : msg.usedVision
                ? <><span>🖼</span> AI read the image to answer this</>
                : <><span>📊</span> AI analysed the table to answer this</>
            }
          </div>
        )}

        {/* Embedded images from source chunks */}
        {msg.sourceChunks?.map((sc, j) =>
          sc.image_urls?.length > 0 && sc.image_urls.map((url, k) => (
            <img key={`${j}-${k}`} src={getImageUrl(url)} alt="Source image"
              style={{ display: "block", maxWidth: "100%", maxHeight: 240, marginTop: 8, borderRadius: "var(--radius)", border: "1px solid var(--border-subtle)", objectFit: "contain", background: "var(--bg-card)" }}
            />
          ))
        )}

        {/* Embedded tables */}
        {msg.sourceChunks?.map((sc, j) =>
          sc.has_table && sc.table_html ? (
            <div key={j} style={{ marginTop: 8, borderRadius: "var(--radius)", border: "1px solid var(--border-subtle)", overflow: "hidden" }}>
              <div style={{ padding: "5px 10px", background: "var(--bg-card)", borderBottom: "1px solid var(--border-subtle)", fontSize: 10, color: "var(--text-faint)", fontWeight: 600 }}>
                Table — {sc.section_title}
              </div>
              <div className="rendered-table" style={{ maxHeight: 180, overflowY: "auto" }}
                dangerouslySetInnerHTML={{ __html: sc.table_html }} />
            </div>
          ) : null
        )}

        {/* Source pills */}
        {msg.sources?.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
            {msg.sources.map((src, j) => (
              <span key={j} style={{ fontSize: 10, padding: "3px 8px", borderRadius: 20, background: "var(--accent-bg)", color: "var(--accent-light)", border: "1px solid var(--accent-border)" }}>
                {src.section_title} · p.{src.page_number}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
