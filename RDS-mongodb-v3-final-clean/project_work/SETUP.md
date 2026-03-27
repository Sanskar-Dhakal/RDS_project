# DocChat v3 — MongoDB Setup Guide

## What's new in v3
- ✅ Real user accounts (register / login) with JWT
- ✅ MongoDB stores all documents, chunks, and chat history
- ✅ Chat history saved per user per document — survives refresh
- ✅ Document ownership — users only see their own docs
- ✅ Delete documents from sidebar

---

## 1. MongoDB Options

### Option A — MongoDB Atlas (recommended, free, no install)
1. Go to https://cloud.mongodb.com and create a free account
2. Create a free M0 cluster
3. Create a database user (Settings → Database Access)
4. Whitelist your IP (Network Access → Add IP → Allow from anywhere: `0.0.0.0/0`)
5. Click "Connect" → "Drivers" → copy the connection string
6. Paste it into `.env`:
   ```
   MONGO_URI=mongodb+srv://youruser:yourpass@cluster0.xxxxx.mongodb.net/docchat
   MONGO_DB=docchat
   ```

### Option B — Local MongoDB
```bash
# macOS
brew tap mongodb/brew && brew install mongodb-community && brew services start mongodb-community

# Ubuntu
sudo apt install -y mongodb && sudo systemctl start mongodb

# Windows — download from https://www.mongodb.com/try/download/community
```
Leave `.env` as-is:
```
MONGO_URI=mongodb://localhost:27017
MONGO_DB=docchat
```

---

## 2. Backend Setup

```bash
cd backend
pip install -r requirements.txt
uvicorn api.main:app --reload --port 8000
```

On first start, MongoDB indexes are created automatically.

---

## 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

---

## 4. First Run

1. Go to http://localhost:5173/login
2. Click **Register** and create your account
3. Upload a document — it's stored to MongoDB under your user
4. Chat — every Q&A pair is saved; reload the page and history remains

---

## MongoDB Collections

| Collection      | What's stored                                        |
|-----------------|------------------------------------------------------|
| `users`         | username, hashed password, role, email               |
| `documents`     | document metadata, manifest, stats (per user)        |
| `chunks`        | full chunk text, images, tables (per document)       |
| `conversations` | chat message history (per user per document)         |

---

## Environment Variables (.env)

| Variable           | Default                        | Description                   |
|--------------------|--------------------------------|-------------------------------|
| `MONGO_URI`        | `mongodb://localhost:27017`    | Atlas or local connection str |
| `MONGO_DB`         | `docchat`                      | Database name                 |
| `JWT_SECRET`       | `change-me-in-production`      | **Change this!**              |
| `JWT_EXPIRE_HOURS` | `24`                           | Token lifetime                |
| `OPENAI_API_KEY`   | —                              | For embeddings + chat         |

---

## API Endpoints

### Auth
```
POST /auth/register   { username, password, email? }
POST /auth/login      { username, password }
GET  /auth/me         → current user info
```

### Documents (require Bearer token)
```
POST   /upload                 Upload PDF/DOCX/TXT
POST   /upload-json            Upload JSON chunks template
POST   /upload-multiple        Upload multiple files
GET    /documents              List my documents
DELETE /documents/{id}         Delete a document
GET    /chunks/{id}            All chunks
GET    /chunk/{id}/{cid}       Single chunk
```

### Chat History
```
GET    /conversations/{doc_id}   Load full chat history
POST   /conversations/{doc_id}   Save a message pair
DELETE /conversations/{doc_id}   Clear history
```
