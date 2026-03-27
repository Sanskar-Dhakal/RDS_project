// ============================================================
// api/client.js — All backend calls with JWT auth
// ============================================================

const BASE_URL = "http://localhost:8000";

// ── Token storage ─────────────────────────────────────────────
export const token = {
  get:    ()       => localStorage.getItem("docchat_token"),
  set:    (t)      => localStorage.setItem("docchat_token", t),
  remove: ()       => localStorage.removeItem("docchat_token"),
};

export const currentUser = {
  get:    ()    => { try { return JSON.parse(localStorage.getItem("docchat_user")); } catch { return null; } },
  set:    (u)   => localStorage.setItem("docchat_user", JSON.stringify(u)),
  remove: ()    => localStorage.removeItem("docchat_user"),
};

// ── Core fetch helper ─────────────────────────────────────────
async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...options.headers };
  const t = token.get();
  if (t) headers["Authorization"] = `Bearer ${t}`;

  // Don't set Content-Type for FormData — browser sets it with boundary
  if (options.body instanceof FormData) delete headers["Content-Type"];

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });

  if (res.status === 401) {
    token.remove();
    currentUser.remove();
    window.dispatchEvent(new Event("auth:logout"));
    throw new Error("Session expired. Please sign in again.");
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }

  if (res.status === 204) return null;
  return res.json();
}

// ── Auth ──────────────────────────────────────────────────────
export async function register(username, password, email = "") {
  const data = await api("/auth/register", {
    method: "POST",
    body:   JSON.stringify({ username, password, email }),
  });
  token.set(data.access_token);
  currentUser.set(data.user);
  return data;
}

export async function login(username, password) {
  const data = await api("/auth/login", {
    method: "POST",
    body:   JSON.stringify({ username, password }),
  });
  token.set(data.access_token);
  currentUser.set(data.user);
  return data;
}

export function logout() {
  token.remove();
  currentUser.remove();
}

// ── Documents ─────────────────────────────────────────────────
export async function uploadDocument(file) {
  const formData = new FormData();
  formData.append("file", file);
  return api("/upload", { method: "POST", body: formData });
}

export async function uploadJsonChunks(file) {
  const formData = new FormData();
  formData.append("file", file);
  return api("/upload-json", { method: "POST", body: formData });
}


export async function listDocuments() {
  return api("/documents");
}

export async function deleteDocument(documentId) {
  return api(`/documents/${documentId}`, { method: "DELETE" });
}

export async function getChunks(documentId) {
  return api(`/chunks/${documentId}`);
}

export async function getChunk(documentId, chunkId) {
  return api(`/chunk/${documentId}/${chunkId}`);
}

// ── Queries ───────────────────────────────────────────────────
export async function queryDocument(documentId, question) {
  return api("/query", {
    method: "POST",
    body:   JSON.stringify({ document_id: documentId, question }),
  });
}

export async function queryDocumentWithVision(documentId, question, chunkId, imagePaths, tableHtml) {
  return api("/query-vision", {
    method: "POST",
    body:   JSON.stringify({
      document_id:  documentId,
      question,
      chunk_id:     chunkId,
      image_paths:  imagePaths,
      table_html:   tableHtml || "",
    }),
  });
}

// ── Floating doc chat ─────────────────────────────────────────
export async function docChat(documentId, question) {
  return api("/doc-chat", {
    method: "POST",
    body:   JSON.stringify({ document_id: documentId, question }),
  });
}

// ── Misc ──────────────────────────────────────────────────────
export function getImageUrl(path) {
  return `${BASE_URL}${path}`;
}