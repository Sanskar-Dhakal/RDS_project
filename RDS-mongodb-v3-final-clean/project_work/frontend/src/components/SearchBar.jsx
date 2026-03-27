import { useState } from "react";

export default function SearchBar({ onSearch, disabled, hasActiveImage }) {
  const [query,   setQuery]   = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!query.trim() || loading || disabled) return;
    setLoading(true);
    try { await onSearch(query); setQuery(""); }
    finally { setLoading(false); }
  };

  const placeholder = disabled
    ? "Upload a document first..."
    : hasActiveImage
      ? "Ask about this image — AI will read and explain it..."
      : "Search — AI will highlight relevant sections...";

  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", width: "100%" }}>
      <div style={{ position: "relative", flex: 1 }}>
        <svg style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}
          width="13" height="13" viewBox="0 0 24 24" fill="none"
          stroke={hasActiveImage ? "#4ade80" : "var(--text-faint)"} strokeWidth="2">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          disabled={disabled || loading}
          placeholder={placeholder}
          style={{ paddingLeft: 34, paddingRight: 12, height: 34, fontSize: 13,
            borderColor: hasActiveImage ? "rgba(34,197,94,0.4)" : undefined }}
        />
      </div>
      <button className="btn btn-accent" onClick={submit}
        disabled={!query.trim() || loading || disabled}
        style={{ height: 34, padding: "0 14px", fontSize: 12, flexShrink: 0 }}>
        {loading ? <><div className="spinner" style={{ width: 12, height: 12 }} /> Thinking</> : "Search"}
      </button>
    </div>
  );
}
