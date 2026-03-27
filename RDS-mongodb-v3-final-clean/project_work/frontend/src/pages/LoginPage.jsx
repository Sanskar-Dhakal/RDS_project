// ============================================================
// LoginPage.jsx — Real login + register with JWT backend
// ============================================================
import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { login, register } from "../api/client";
import { useAuth } from "../App";

export default function LoginPage() {
  const navigate  = useNavigate();
  const location  = useLocation();
  const { setUser } = useAuth();
  const from      = location.state?.from?.pathname || "/";

  const [mode,     setMode]     = useState("login");   // "login" | "register"
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email,    setEmail]    = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (mode === "register") {
      if (password !== confirm) return setError("Passwords do not match.");
      if (password.length < 6)  return setError("Password must be at least 6 characters.");
      if (username.length < 3)  return setError("Username must be at least 3 characters.");
    }

    setLoading(true);
    try {
      const data = mode === "login"
        ? await login(username, password)
        : await register(username, password, email);

      setUser(data.user);
      navigate(from, { replace: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      height: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "var(--bg-base)", padding: 20,
    }}>
      <div style={{ width: "100%", maxWidth: 420 }}>

        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{
            width: 60, height: 60, borderRadius: 18, margin: "0 auto 16px",
            background: "linear-gradient(135deg, var(--accent), #14b8a6)",
            display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: "0 10px 36px rgba(108,99,255,0.28)",
          }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
              <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>
            </svg>
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>DocChat</h1>
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
            {mode === "login" ? "Sign in to your account" : "Create your account"}
          </p>
        </div>

        {/* Card */}
        <div style={{
          background: "var(--bg-panel)", border: "1px solid var(--border-normal)",
          borderRadius: "var(--radius-lg)", padding: "28px 24px",
          boxShadow: "0 4px 24px rgba(0,0,0,0.06)",
        }}>

          {/* Mode toggle */}
          <div style={{
            display: "flex", background: "var(--bg-base)",
            borderRadius: "var(--radius-md)", padding: 3, marginBottom: 20,
          }}>
            {[["login","Sign In"], ["register","Register"]].map(([m, label]) => (
              <button key={m}
                type="button"
                onClick={() => { setMode(m); setError(""); }}
                style={{
                  flex: 1, padding: "7px 0", border: "none", cursor: "pointer",
                  borderRadius: "var(--radius)", fontSize: 13, fontWeight: 500,
                  background: mode === m ? "var(--bg-panel)" : "transparent",
                  color:      mode === m ? "var(--text-primary)" : "var(--text-muted)",
                  boxShadow:  mode === m ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
                  transition: "all 0.15s",
                }}
              >{label}</button>
            ))}
          </div>

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>

            {/* Username */}
            <div>
              <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", display: "block", marginBottom: 5, letterSpacing: "0.05em" }}>
                USERNAME
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={mode === "login" ? "Your username" : "Choose a username"}
                autoFocus autoComplete="username" required
                style={{ borderRadius: "var(--radius-md)" }}
              />
            </div>

            {/* Email (register only) */}
            {mode === "register" && (
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", display: "block", marginBottom: 5, letterSpacing: "0.05em" }}>
                  EMAIL <span style={{ color: "var(--text-faint)", fontWeight: 400 }}>(optional)</span>
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  autoComplete="email"
                  style={{ borderRadius: "var(--radius-md)" }}
                />
              </div>
            )}

            {/* Password */}
            <div>
              <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", display: "block", marginBottom: 5, letterSpacing: "0.05em" }}>
                PASSWORD
              </label>
              <div style={{ position: "relative" }}>
                <input
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "At least 6 characters" : "Your password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  required
                  style={{ borderRadius: "var(--radius-md)", paddingRight: 40 }}
                />
                <button type="button" onClick={() => setShowPass(v => !v)}
                  style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                    background: "none", border: "none", cursor: "pointer", color: "var(--text-faint)",
                    display: "flex", padding: 4 }}>
                  {showPass
                    ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  }
                </button>
              </div>
            </div>

            {/* Confirm password (register only) */}
            {mode === "register" && (
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", display: "block", marginBottom: 5, letterSpacing: "0.05em" }}>
                  CONFIRM PASSWORD
                </label>
                <input
                  type={showPass ? "text" : "password"}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repeat password"
                  autoComplete="new-password"
                  required
                  style={{ borderRadius: "var(--radius-md)" }}
                />
              </div>
            )}

            {/* Error */}
            {error && (
              <div style={{
                padding: "9px 12px", borderRadius: "var(--radius)",
                background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.2)",
                color: "#ef4444", fontSize: 13,
              }}>
                ⚠ {error}
              </div>
            )}

            {/* Submit */}
            <button type="submit" className="btn btn-accent"
              disabled={loading}
              style={{ justifyContent: "center", padding: "11px 0", fontSize: 14, marginTop: 2 }}>
              {loading
                ? <span style={{ display:"flex", alignItems:"center", gap:8 }}>
                    <span className="spinner" style={{ width:14, height:14, borderWidth:2 }}/> 
                    {mode === "login" ? "Signing in…" : "Creating account…"}
                  </span>
                : (mode === "login" ? "Sign in" : "Create account")
              }
            </button>
          </form>
        </div>

        <p style={{ textAlign: "center", marginTop: 18, fontSize: 12, color: "var(--text-faint)" }}>
          DocChat · Multimodal RAG · v3.0
        </p>
      </div>
    </div>
  );
}
