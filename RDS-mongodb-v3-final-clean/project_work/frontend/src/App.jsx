// ============================================================
// App.jsx — Router + Auth context
//
// Auth stored in localStorage via api/client.js
// Session lost only on logout or token expiry (24h)
// ============================================================
import { useState, useEffect, createContext, useContext } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { currentUser, logout as apiLogout } from "./api/client";
import LoginPage     from "./pages/LoginPage";
import HomePage      from "./pages/HomePage";
import WorkspacePage from "./pages/WorkspacePage";

// ── Auth context ──────────────────────────────────────────────
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return children;
}

export default function App() {
  const [user, setUser] = useState(() => currentUser.get());

  // Listen for automatic logout (token expiry → 401)
  useEffect(() => {
    const handler = () => setUser(null);
    window.addEventListener("auth:logout", handler);
    return () => window.removeEventListener("auth:logout", handler);
  }, []);

  const handleLogin  = (u) => setUser(u);
  const handleLogout = () => { apiLogout(); setUser(null); };

  return (
    <AuthContext.Provider value={{ user, setUser: handleLogin, logout: handleLogout }}>
      <Routes>
        {/* Public */}
        <Route
          path="/login"
          element={user ? <Navigate to="/" replace /> : <LoginPage />}
        />

        {/* Protected */}
        <Route path="/" element={
          <RequireAuth><HomePage /></RequireAuth>
        }/>
        <Route path="/workspace/:docId" element={
          <RequireAuth><WorkspacePage /></RequireAuth>
        }/>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthContext.Provider>
  );
}
