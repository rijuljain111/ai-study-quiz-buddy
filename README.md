# AI Study & Quiz Buddy — Multi-File RAG Learning Assistant

[![Live App](https://img.shields.io/badge/Live%20Demo-ai--study--quiz--buddy.vercel.app-6366f1?style=for-the-badge&logo=vercel&logoColor=white)](https://ai-study-quiz-buddy.vercel.app)

> **Live App:** [https://ai-study-quiz-buddy.vercel.app](https://ai-study-quiz-buddy.vercel.app)

**AI Study & Quiz Buddy** turns pasted notes, PDFs, PowerPoint decks, Word docs, code files, or entire uploaded folders into an interactive study coach featuring **client-side chunked BM25 RAG with source filename citations**, an **Ask Tutor** chat, **flip-flashcards with memory tips**, and **auto-graded multiple-choice quizzes** powered by server-side Google Gemini.

---

## RAG Architecture & Theory (`src/lib/rag.ts`)

Instead of blindly truncating large lecture folders at a prompt limit, the app indexes up to **`300,000` characters** directly inside the browser and selects only the highest-value chunks (up to **`22,000` chars**) per API request, safely under the backend's **`24,000`-char** guard.

```mermaid
flowchart LR
    A["Files / Folder / Pasted Notes (up to 300k chars)"] --> B["Client Extractor (PDF / PPTX / DOCX / Text / Code)"]
    B --> C["Overlapping Chunker (1400 chars, 160 overlap)"]
    C --> D{"Study Mode"}
    D -->|"Ask Tutor (topK=8)"| E["BM25 Retrieval (k1=1.2, b=0.75)"]
    D -->|"Flashcards / Quiz (topK=10)"| F["Round-Robin Cross-File Sampling"]
    E --> G["POST /api/study (<= 22k context)"]
    F --> G
    G --> H["Gemini (server-only) + Source Citation Badges"]
```

### 1. Client-Side Multi-Format Extraction (`src/lib/extractText.ts`)
- **PDF (`.pdf`):** `pdfjs-dist` (`^6.5.438`, worker loaded from `unpkg.com`), tags `[Page N]`.
- **PowerPoint (`.pptx`):** `jszip` reads sorted `ppt/slides/slideN.xml` `<a:t>` nodes, tags `[Slide N]`.
- **Word (`.docx`):** `jszip` parses `word/document.xml` `<w:t>` nodes.
- **Text & Code:** `.txt`, `.md`, `.markdown`, `.csv`, `.json`, `.ts`, `.tsx`, `.js`, `.jsx`, `.py`, `.html`, `.css`, `.java`, `.c`, `.cpp`, `.xml`, `.yaml`, `.yml`.
- **Folder Uploads:** supports drag-and-drop and `webkitdirectory` folder selection, emitting `--- <relative/path> ---` delimiters so every chunk remembers its exact source file.

### 2. Overlapping Window Chunking (`chunkStudyMaterial`)
- Recognizes both `--- filename ---` and `=== FILE: filename ===` / `=== filename ===` headers.
- Window size **`1,400` chars** with **`160`-char overlap** so definitions and formulas spanning boundaries remain intact.
- Prefers splitting on newlines or spaces once past `55%` of the window size to avoid cutting words mid-token.

### 3. BM25 Retrieval Formula (`retrieveStudyChunks`)
For **Ask Tutor** queries, tokens (lowercase alphanumeric/hyphen, length `≥ 2`, 31 stopwords removed) are scored across `${source} ${text}` using **Okapi BM25** with **`k1 = 1.2`** and **`b = 0.75`**:

$$\operatorname{IDF}(q) = \ln\!\left(1 + \frac{N - \operatorname{df}(q) + 0.5}{\operatorname{df}(q) + 0.5}\right)$$

$$\operatorname{score}(D, q) = \sum_{q_i \in Q} \operatorname{IDF}(q_i) \cdot \frac{f(q_i, D) \cdot (k_1 + 1)}{f(q_i, D) + k_1 \cdot \left(1 - b + b \cdot \frac{|D|}{\operatorname{avgdl}}\right)}$$

- Includes a **`+0.35`** substring fallback when a query term (`length ≥ 4`) appears inside a larger compound token.
- If a prompt has zero lexical overlap (e.g., *"summarize the main ideas"*), retrieval automatically falls back to **round-robin cross-file sampling**.

### 4. Round-Robin Cross-File Sampling
For **Flashcards** and **Quiz Mode** (`topK = 10`, empty query), chunks are grouped by source filename and interleaved (`round 0` from every file, then `round 1`, etc.) so quizzes and decks cover your **entire uploaded folder** instead of just Chapter 1.

---

## Study Modes, Difficulty Levels & API Contract (`POST /api/study`)

Three depth presets control system prompting: **`ELI5`** (`beginner`), **`Exam Prep`** (`exam`, default), and **`Deep Dive`** (`deep`).

| Mode | Params | Response Schema |
| --- | --- | --- |
| `ask` | `temp = 0.4`, `question ≤ 1,000` chars, last `6` chat turns | `{ answer }` with inline `[Source: filename]` guidance; UI attaches `RAG Sources:` filename badges |
| `flashcards` | `temp = 0.3`, JSON mode | `{ flashcards }` — **6** cards: `{ front, back, tip }` |
| `quiz` | `temp = 0.3`, JSON mode | `{ questions }` — **5** MCQs: `{ question, options[4], correctIndex (0–3), explanation }` |

---

## Tech Stack & Security

- **Framework:** Next.js `15.5` (App Router), React `19`, TypeScript `5.8`, Tailwind CSS, Lucide React
- **Client Parsers:** `pdfjs-dist` (`^6.5.438`), `jszip` (`^3.10.2`)
- **AI & Limits:** Google Gemini REST API (`gemini-3.5-flash-lite` default, `maxOutputTokens: 2048`), server-side `GEMINI_API_KEY` only, `24,000`-char API material cap, `15` req / `60 s` per IP in-memory rate limit (`HTTP 429`).

---

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Required | Server-side Gemini API key (never exposed to browser) |
| `GEMINI_MODEL` | Optional | Overrides default model (`gemini-3.5-flash-lite`) |

---

## Run Locally

```bash
copy .env.example .env.local
# Add GEMINI_API_KEY
npm install
npm run dev
```

Build & lint: `npm run build && npm run start && npm run lint`.

---

## Author

Built by **Rijul Jain** · Computer Science & Bioscience, Uka Tarsadia University, Bardoli  
Portfolio: [https://rijul-jain.vercel.app](https://rijul-jain.vercel.app)
