# Multimodal RAG Document Chat

Upload a PDF, DOCX, or TXT — the AI chunks it by section, indexes it, and lets
you ask questions with grounded answers including embedded images and tables.

---

## Project Structure

```
rag_project/
├── backend/
│   ├── core/
│   │   ├── ingestion.py      ← Parse + chunk + extract images/tables
│   │   ├── vectorstore.py    ← Embed with FastEmbed, index in Qdrant
│   │   └── rag.py            ← RAG chain via OpenRouter LLM
│   ├── api/
│   │   └── main.py           ← FastAPI endpoints
│   ├── tests/
│   │   └── test_backend.py
│   ├── .env                  ← Add OPENROUTER_API_KEY here
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── api/client.js          ← All backend calls
    │   ├── styles/global.css      ← Design tokens + utilities
    │   ├── pages/
    │   │   ├── HomePage.jsx       ← Welcome + upload + history
    │   │   └── WorkspacePage.jsx  ← 3-panel workspace
    │   └── components/
    │       ├── HistorySidebar.jsx ← Left nav (document history)
    │       ├── SearchBar.jsx      ← Smart AI search
    │       ├── SectionSidebar.jsx ← Section list + highlights
    │       ├── ChunkViewer.jsx    ← Text + table + image viewer
    │       └── ChatPanel.jsx      ← Chat with embedded visuals
    ├── package.json
    └── vite.config.js
```

---

## Setup

### Backend

```bash
cd backend

# Install dependencies
pip install -r requirements.txt

# Create .env file and add your key
echo "OPENROUTER_API_KEY=your_key_here" > .env

# Run
uvicorn api.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
# Open http://localhost:3000
```

---

## How It Works

1. Upload PDF/DOCX/TXT → chunked by title headings (max 3000 chars each)
2. Images extracted with YOLOX hi-res strategy + Tesseract OCR
3. Tables preserved as HTML for rendering
4. All chunks embedded with BAAI/bge-small-en-v1.5 and stored in Qdrant
5. Ask questions → top 5 chunks retrieved → Gemini generates grounded answer
6. Source chunks highlighted in sidebar, images/tables embedded in chat answer

---

## Requirements

- Python 3.10+
- Node.js 18+
- Tesseract OCR at `C:\Program Files\Tesseract-OCR\tesseract.exe`
- OpenRouter API key (free tier at openrouter.ai)
