// ============================================================
// FloatingChat.jsx — Floating, resizable, document-aware chat
// ============================================================
import { useState, useRef, useEffect, useCallback } from "react";
import { docChat } from "../api/client";

const MIN_W = 320;
const MIN_H = 380;
const DEFAULT_W = 380;
const DEFAULT_H = 480;

export default function FloatingChat({ documentId, documentName }) {
  const [open,     setOpen]     = useState(false);
  const [messages, setMessages] = useState([]);
  const [input,    setInput]    = useState("");
  const [loading,  setLoading]  = useState(false);
  // panel size
  const [size, setSize] = useState({ w: DEFAULT_W, h: DEFAULT_H });
  // track which doc we last chatted with
  const lastDocRef  = useRef(null);
  const bottomRef   = useRef();
  const panelRef    = useRef();
  // for resize drag
  const resizing    = useRef(false);
  const resizeStart = useRef({});

  // Reset / add a welcome message when document switches
  useEffect(() => {
    if (!documentId) return;
    if (lastDocRef.current !== documentId) {
      lastDocRef.current = documentId;
      setMessages([{
        role: "ai",
        text: `I'm ready to answer questions about "${documentName || documentId}". Ask me about any section — Introduction, Conclusion, or anything else in this document.`,
      }]);
    }
  }, [documentId, documentName]);

  // Auto-scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const send = async () => {
    const q = input.trim();
    if (!q || !documentId || loading) return;
    setInput("");
    setMessages(prev => [...prev, { role: "user", text: q }]);
    setLoading(true);
    try {
      const result = await docChat(documentId, q);
      setMessages(prev => [...prev, {
        role: "ai",
        text: result.answer,
        sources: result.sources || [],
      }]);
    } catch (e) {
      const msg = e.message || "Unknown error";
      const friendly =
        msg.includes("404") || msg.toLowerCase().includes("not found")
          ? "Document index not found. Retrying — please send your message again."
          : msg.includes("403")
          ? "Access denied. Are you signed in to the correct account?"
          : msg.includes("500")
          ? "Server error while answering. Check your API key / model config."
          : `Error: ${msg}`;
      setMessages(prev => [...prev, {
        role: "ai",
        text: friendly,
        isError: true,
      }]);
    } finally {
      setLoading(false);
    }
  };

  // ── Resize logic (drag top-left corner of panel) ──────────
  const onResizeMouseDown = useCallback((e) => {
    e.preventDefault();
    resizing.current = true;
    resizeStart.current = {
      x: e.clientX,
      y: e.clientY,
      w: size.w,
      h: size.h,
    };

    const onMove = (ev) => {
      if (!resizing.current) return;
      const dx = resizeStart.current.x - ev.clientX; // dragging left = wider
      const dy = resizeStart.current.y - ev.clientY; // dragging up   = taller
      setSize({
        w: Math.max(MIN_W, resizeStart.current.w + dx),
        h: Math.max(MIN_H, resizeStart.current.h + dy),
      });
    };

    const onUp = () => {
      resizing.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [size]);

  return (
    <>
      {/* ── Floating trigger button ── */}
      <button
        onClick={() => setOpen(v => !v)}
        title={open ? "Close chat" : "Open document chat"}
        style={{
          position: "fixed",
          right: 20,
          bottom: 24,
          zIndex: 1000,
          width: 46,
          height: 46,
          borderRadius: "50%",
          border: "none",
          background: open
            ? "var(--text-muted)"
            : "linear-gradient(135deg, var(--accent), #14b8a6)",
          color: "#fff",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "0 4px 18px rgba(108,99,255,0.4)",
          transition: "transform 0.18s, background 0.18s",
          transform: open ? "rotate(45deg)" : "none",
        }}
      >
        {open ? (
          // X icon when open
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        ) : (
          // Chat bubble icon
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>
          </svg>
        )}
      </button>

      {/* ── Floating panel ── */}
      {open && (
        <div
          ref={panelRef}
          style={{
            position: "fixed",
            right: 20,
            bottom: 80,
            zIndex: 999,
            width:  size.w,
            height: size.h,
            background: "var(--bg-panel)",
            border: "1px solid var(--border-normal)",
            borderRadius: 14,
            boxShadow: "0 8px 40px rgba(0,0,0,0.18)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            userSelect: resizing.current ? "none" : "auto",
          }}
        >
          {/* Resize handle — top-left corner */}
          <div
            onMouseDown={onResizeMouseDown}
            title="Drag to resize"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: 18,
              height: 18,
              cursor: "nw-resize",
              zIndex: 10,
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "flex-start",
              padding: 4,
            }}
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M1 9 L9 1" stroke="var(--border-normal)" strokeWidth="1.5" strokeLinecap="round"/>
              <path d="M5 9 L9 5" stroke="var(--border-normal)" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>

          {/* Header */}
          <div style={{
            padding: "11px 14px 10px",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexShrink: 0,
          }}>
            <div style={{
              width: 26, height: 26, borderRadius: 7,
              background: "linear-gradient(135deg, var(--accent), #14b8a6)",
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2">
                <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>
              </svg>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)", lineHeight: 1.2 }}>
                Document Chat
              </div>
              <div style={{
                fontSize: 10, color: "var(--text-faint)",
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              }}>
                {documentName || (documentId ? `Doc: ${documentId}` : "No document selected")}
              </div>
            </div>
            {/* Clear button */}
            <button
              onClick={() => setMessages([{
                role: "ai",
                text: `Chat cleared. Ask me anything about "${documentName || documentId}".`,
              }])}
              title="Clear chat"
              style={{
                background: "none", border: "none", cursor: "pointer",
                color: "var(--text-faint)", padding: 4, borderRadius: 6,
                display: "flex", alignItems: "center",
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/>
                <path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
              </svg>
            </button>
          </div>

          {/* Messages */}
          <div style={{
            flex: 1, overflowY: "auto", padding: "12px 14px",
            display: "flex", flexDirection: "column", gap: 12,
          }}>
            {messages.map((msg, i) => (
              <FloatBubble key={i} msg={msg} />
            ))}
            {loading && (
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <MiniAvatar />
                <div style={{
                  padding: "10px 12px",
                  background: "var(--bg-card)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "12px 12px 12px 4px",
                  display: "flex", gap: 4,
                }}>
                  <span className="dot"/><span className="dot"/><span className="dot"/>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div style={{
            padding: "10px 12px",
            borderTop: "1px solid var(--border-subtle)",
            display: "flex", gap: 8, alignItems: "flex-end", flexShrink: 0,
          }}>
            <textarea
              rows={1}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              disabled={!documentId || loading}
              placeholder={
                documentId
                  ? "Ask about any section of this doc…"
                  : "Open a document first"
              }
              style={{
                flex: 1, resize: "none", height: 36, paddingTop: 8,
                fontSize: 12,
              }}
            />
            <button
              className="btn btn-accent"
              onClick={send}
              disabled={!documentId || loading || !input.trim()}
              style={{ height: 36, padding: "0 12px", flexShrink: 0 }}
            >
              {loading
                ? <div className="spinner" style={{ width: 12, height: 12 }} />
                : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="22" y1="2" x2="11" y2="13"/>
                    <polygon points="22 2 15 22 11 13 2 9 22 2"/>
                  </svg>
              }
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function MiniAvatar() {
  return (
    <div style={{
      width: 22, height: 22, borderRadius: 6,
      background: "linear-gradient(135deg, var(--accent), #14b8a6)",
      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
    }}>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5">
        <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>
      </svg>
    </div>
  );
}

function FloatBubble({ msg }) {
  const isUser = msg.role === "user";
  return (
    <div style={{
      display: "flex",
      justifyContent: isUser ? "flex-end" : "flex-start",
      gap: 7,
      alignItems: "flex-start",
    }}>
      {!isUser && <MiniAvatar />}
      <div style={{ maxWidth: "82%", minWidth: 0 }}>
        <div style={{
          padding: "9px 12px",
          borderRadius: isUser ? "12px 12px 4px 12px" : "12px 12px 12px 4px",
          background: isUser
            ? "var(--accent)"
            : msg.isError ? "rgba(239,68,68,0.1)" : "var(--bg-card)",
          border: `1px solid ${msg.isError ? "rgba(239,68,68,0.3)" : "var(--border-subtle)"}`,
          color: isUser ? "#fff" : msg.isError ? "#fca5a5" : "var(--text-primary)",
          fontSize: 12.5,
          lineHeight: 1.55,
          wordBreak: "break-word",
        }}>
          {msg.text}
        </div>
        {/* Source pills */}
        {msg.sources?.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 3, marginTop: 6 }}>
            {msg.sources.map((src, j) => (
              <span key={j} style={{
                fontSize: 10, padding: "2px 7px", borderRadius: 20,
                background: "var(--accent-bg)", color: "var(--accent-light)",
                border: "1px solid var(--accent-border)",
              }}>
                {src.section_title} · p.{src.page_number}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}