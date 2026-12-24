"use client";

import React, { useRef, useState } from "react";
import {
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileUp,
  FolderUp,
  HelpCircle,
  Layers,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { extractTextFromFiles } from "@/lib/extractText";
import { chunkStudyMaterial, retrieveStudyChunks } from "@/lib/rag";
import type {
  ChatMessage,
  DifficultyLevel,
  Flashcard,
  QuizQuestion,
  StudyMode,
} from "@/types/study";

const SAMPLE_TOPICS: Array<{ label: string; content: string }> = [
  {
    label: "Binary Search Trees",
    content:
      "A Binary Search Tree (BST) is a node-based binary tree data structure where for every node: all keys in its left subtree are strictly less than the node's key, and all keys in its right subtree are strictly greater. Average-case search, insertion, and deletion take O(log n) time, while worst-case (skewed tree) degrades to O(n). In-order traversal of a BST visits nodes in sorted ascending order.",
  },
  {
    label: "Photosynthesis",
    content:
      "Photosynthesis is the process by which green plants, algae, and certain bacteria convert light energy into chemical energy. In the light-dependent reactions (thylakoid membranes), chlorophyll absorbs sunlight to split water (H2O), releasing O2 and producing ATP and NADPH. In the Calvin Cycle (stroma), ATP and NADPH drive the fixation of CO2 into glucose (C6H12O6).",
  },
  {
    label: "HTTP & REST APIs",
    content:
      "REST (Representational State Transfer) is an architectural style for web APIs built over HTTP. Common HTTP methods include GET (read, idempotent), POST (create), PUT (full replace, idempotent), PATCH (partial update), and DELETE (remove). Standard status codes: 200 OK, 201 Created, 400 Bad Request, 401 Unauthorized, 404 Not Found, 429 Too Many Requests, and 500 Internal Server Error.",
  },
];

const QUICK_QUESTIONS = [
  "Summarize the 3 most important takeaways.",
  "What are common exam traps on this topic?",
  "Give me a real-world analogy to remember this.",
];

const MAX_MATERIAL_LENGTH = 24_000;
const MAX_RAG_INDEX_LENGTH = 300_000;

export default function StudyBuddyApp() {
  const [material, setMaterial] = useState<string>(SAMPLE_TOPICS[0].content);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("exam");
  const [activeTab, setActiveTab] = useState<StudyMode>("ask");
  const [error, setError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [extracting, setExtracting] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Ask Tutor state
  const [question, setQuestion] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [asking, setAsking] = useState<boolean>(false);

  // Flashcards state
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [cardIndex, setCardIndex] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [mastered, setMastered] = useState<Record<number, boolean>>({});
  const [loadingCards, setLoadingCards] = useState<boolean>(false);

  // Quiz state
  const [quiz, setQuiz] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [loadingQuiz, setLoadingQuiz] = useState<boolean>(false);

  async function handleAsk(customQuestion?: string) {
    const q = (customQuestion ?? question).trim();
    if (!q || !material.trim() || asking) return;

    setError(null);
    setAsking(true);
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: "user", content: q },
    ];
    setMessages(nextMessages);
    if (!customQuestion) setQuestion("");

    try {
      const rag = retrieveStudyChunks(material, q, MAX_MATERIAL_LENGTH - 2_000, 8);
      const res = await fetch("/api/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "ask",
          material: rag.contextText || material.slice(0, MAX_MATERIAL_LENGTH),
          question: q,
          difficulty,
          history: messages,
        }),
      });
      const data = (await res.json()) as { answer?: string; error?: string };
      if (!res.ok || !data.answer) {
        throw new Error(data.error || "Failed to get an answer.");
      }
      setMessages([
        ...nextMessages,
        {
          role: "assistant",
          content: data.answer,
          sources: rag.totalChunks > 0 ? rag.sources : undefined,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setAsking(false);
    }
  }

  async function handleGenerateFlashcards() {
    if (!material.trim() || loadingCards) return;
    setError(null);
    setLoadingCards(true);
    setIsFlipped(false);
    setCardIndex(0);
    setMastered({});

    try {
      const rag = retrieveStudyChunks(material, "", MAX_MATERIAL_LENGTH - 2_000, 10);
      const res = await fetch("/api/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "flashcards",
          material: rag.contextText || material.slice(0, MAX_MATERIAL_LENGTH),
          difficulty,
        }),
      });
      const data = (await res.json()) as {
        flashcards?: Flashcard[];
        error?: string;
      };
      if (!res.ok || !data.flashcards) {
        throw new Error(data.error || "Failed to generate flashcards.");
      }
      setFlashcards(data.flashcards);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoadingCards(false);
    }
  }

  async function handleGenerateQuiz() {
    if (!material.trim() || loadingQuiz) return;
    setError(null);
    setLoadingQuiz(true);
    setAnswers({});

    try {
      const rag = retrieveStudyChunks(material, "", MAX_MATERIAL_LENGTH - 2_000, 10);
      const res = await fetch("/api/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "quiz",
          material: rag.contextText || material.slice(0, MAX_MATERIAL_LENGTH),
          difficulty,
        }),
      });
      const data = (await res.json()) as {
        questions?: QuizQuestion[];
        error?: string;
      };
      if (!res.ok || !data.questions) {
        throw new Error(data.error || "Failed to generate quiz.");
      }
      setQuiz(data.questions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoadingQuiz(false);
    }
  }

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;

    setError(null);
    setUploadStatus(null);
    setExtracting(true);

    try {
      const { combinedText, processedFiles, skippedFiles } =
        await extractTextFromFiles(fileList);

      if (processedFiles.length === 0 || !combinedText) {
        setError(
          "No readable text found. Supported formats: PDF, PPTX, DOCX, TXT, MD, CSV, JSON, and code files."
        );
        return;
      }

      const wasTrimmed = combinedText.length > MAX_RAG_INDEX_LENGTH;
      const finalText = wasTrimmed
        ? combinedText.slice(0, MAX_RAG_INDEX_LENGTH)
        : combinedText;

      setMaterial(finalText);
      const indexedChunks = chunkStudyMaterial(finalText).length;

      const parts = [
        `RAG indexed ${processedFiles.length} file${
          processedFiles.length > 1 ? "s" : ""
        } (${indexedChunks} chunks)`,
      ];
      if (skippedFiles.length > 0) {
        parts.push(`${skippedFiles.length} skipped`);
      }
      if (wasTrimmed) {
        parts.push(
          `capped at ${MAX_RAG_INDEX_LENGTH.toLocaleString()} chars`
        );
      }
      setUploadStatus(parts.join(" • "));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to read uploaded files."
      );
    } finally {
      setExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (folderInputRef.current) folderInputRef.current.value = "";
    }
  }

  const masteredCount = Object.values(mastered).filter(Boolean).length;
  const answeredCount = Object.keys(answers).length;
  const quizScore = quiz.reduce((score, q, idx) => {
    return answers[idx] === q.correctIndex ? score + 1 : score;
  }, 0);

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40">
            <Brain className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              AI Study &amp; Quiz Buddy
            </h1>
            <p className="flex items-center gap-1.5 text-xs text-slate-400 sm:text-sm">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Server-side Gemini API &bull; Rate-limited &amp; Vercel-ready
            </p>
          </div>
        </div>

        {/* Difficulty Selector */}
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-1">
          {(
            [
              { id: "beginner", label: "ELI5" },
              { id: "exam", label: "Exam Prep" },
              { id: "deep", label: "Deep Dive" },
            ] as const
          ).map((level) => (
            <button
              key={level.id}
              type="button"
              onClick={() => setDifficulty(level.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                difficulty === level.id
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {level.label}
            </button>
          ))}
        </div>
      </header>

      {/* Error Banner */}
      {error && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-semibold text-rose-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Two-Column Workspace */}
      <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Study Material */}
        <section
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handleFilesSelected(e.dataTransfer.files);
          }}
          className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-5 lg:col-span-5"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-300">
              <BookOpen className="h-4 w-4 text-indigo-400" />
              Study Notes / Topic
            </h2>
            <span className="text-xs text-slate-500">
              {material.length.toLocaleString()} /{" "}
              {MAX_RAG_INDEX_LENGTH.toLocaleString()} chars
              {material.length > MAX_MATERIAL_LENGTH ? " • RAG" : ""}
            </span>
          </div>

          {/* Upload Files / Folder */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.pptx,.docx,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.html,.css,.java,.c,.cpp"
              onChange={(e) => void handleFilesSelected(e.target.files)}
              className="hidden"
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({
                webkitdirectory: "",
                directory: "",
              } as React.InputHTMLAttributes<HTMLInputElement>)}
              onChange={(e) => void handleFilesSelected(e.target.files)}
              className="hidden"
            />

            <button
              type="button"
              disabled={extracting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/20 disabled:opacity-50"
            >
              {extracting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileUp className="h-3.5 w-3.5" />
              )}
              Upload PDF / PPTX / Files
            </button>

            <button
              type="button"
              disabled={extracting}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500/50 hover:text-white disabled:opacity-50"
            >
              <FolderUp className="h-3.5 w-3.5" />
              Upload Folder
            </button>
          </div>

          {uploadStatus && (
            <div className="mb-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
              {uploadStatus}
            </div>
          )}

          {/* Quick Sample Topics */}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {SAMPLE_TOPICS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setMaterial(sample.content);
                  setUploadStatus(null);
                }}
                className="rounded-full border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-xs text-slate-300 transition hover:border-indigo-500/60 hover:text-white"
              >
                {sample.label}
              </button>
            ))}
          </div>

          <textarea
            value={material}
            onChange={(e) => setMaterial(e.target.value)}
            maxLength={MAX_RAG_INDEX_LENGTH}
            placeholder="Paste notes, type a topic, or drag & drop PDF, PPTX, DOCX, TXT, or MD files here..."
            className="min-h-[240px] flex-1 resize-none rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-sm leading-relaxed text-slate-200 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />

          <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
            <span>Supports PDF, PPTX, DOCX, TXT, MD &amp; folders.</span>
            <button
              type="button"
              onClick={() => {
                setMaterial("");
                setUploadStatus(null);
              }}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </section>

        {/* Right Column: Interactive Modes */}
        <section className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-5 lg:col-span-7">
          {/* Mode Tabs */}
          <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-1">
            {(
              [
                { id: "ask", label: "Ask Tutor", icon: HelpCircle },
                { id: "flashcards", label: "Flashcards", icon: Layers },
                { id: "quiz", label: "Quiz Mode", icon: Sparkles },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition sm:text-sm ${
                  activeTab === id
                    ? "bg-indigo-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          {/* TAB 1: ASK TUTOR */}
          {activeTab === "ask" && (
            <div className="flex flex-1 flex-col">
              <div className="mb-3 flex flex-wrap gap-1.5">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={asking || !material.trim()}
                    onClick={() => handleAsk(q)}
                    className="rounded-lg border border-slate-800 bg-slate-800/50 px-2.5 py-1 text-xs text-slate-300 transition hover:border-indigo-500/60 hover:text-white disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="mb-3 flex-1 space-y-3 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-4 min-h-[260px] max-h-[380px]">
                {messages.length === 0 ? (
                  <div className="flex h-full min-h-[220px] flex-col items-center justify-center text-center text-sm text-slate-500">
                    <HelpCircle className="mb-2 h-8 w-8 text-slate-600" />
                    <p>Ask any question about your notes or topic.</p>
                    <p className="mt-1 text-xs text-slate-600">
                      Or click one of the quick prompts above to start.
                    </p>
                  </div>
                ) : (
                  messages.map((msg, i) => (
                    <div
                      key={i}
                      className={`rounded-xl p-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        msg.role === "user"
                          ? "ml-8 bg-indigo-600/20 text-indigo-100 border border-indigo-500/30"
                          : "mr-4 bg-slate-800/80 text-slate-200 border border-slate-700/60"
                      }`}
                    >
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider opacity-60">
                        {msg.role === "user" ? "You" : "Study Buddy"}
                      </div>
                      {msg.content}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-700/60 pt-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300/80">
                            RAG Sources:
                          </span>
                          {msg.sources.slice(0, 4).map((src, sIdx) => (
                            <span
                              key={`${src.source}-${sIdx}`}
                              title={src.snippet}
                              className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200"
                            >
                              {src.source}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
                {asking && (
                  <div className="flex items-center gap-2 text-xs text-indigo-300">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Thinking...
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAsk();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={1000}
                  placeholder="Ask a question about your study material..."
                  className="flex-1 rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={asking || !question.trim() || !material.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  Ask
                </button>
              </form>
            </div>
          )}

          {/* TAB 2: FLASHCARDS */}
          {activeTab === "flashcards" && (
            <div className="flex flex-1 flex-col">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  {flashcards.length > 0
                    ? `Mastered ${masteredCount} of ${flashcards.length} cards`
                    : "Generate 6 interactive flashcards from your notes."}
                </p>
                <button
                  type="button"
                  onClick={handleGenerateFlashcards}
                  disabled={loadingCards || !material.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  {loadingCards ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {flashcards.length > 0 ? "Regenerate" : "Generate Flashcards"}
                </button>
              </div>

              {flashcards.length === 0 ? (
                <div className="flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-sm text-slate-500">
                  <Layers className="mb-2 h-8 w-8 text-slate-600" />
                  Click &ldquo;Generate Flashcards&rdquo; to turn your notes
                  into active-recall cards.
                </div>
              ) : (
                <div className="flex flex-1 flex-col justify-between gap-4">
                  {/* Card */}
                  <button
                    type="button"
                    onClick={() => setIsFlipped((f) => !f)}
                    className="group flex min-h-[220px] w-full flex-col items-center justify-center rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-slate-900 to-slate-950 p-6 text-center shadow-inner transition hover:border-indigo-400/60"
                  >
                    <span className="mb-3 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                      {isFlipped ? "Answer" : "Question / Term"} &bull; Card{" "}
                      {cardIndex + 1}/{flashcards.length}
                    </span>
                    <p className="text-base font-medium leading-relaxed text-white sm:text-lg">
                      {isFlipped
                        ? flashcards[cardIndex].back
                        : flashcards[cardIndex].front}
                    </p>
                    {isFlipped && flashcards[cardIndex].tip && (
                      <p className="mt-4 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
                        Memory Tip: {flashcards[cardIndex].tip}
                      </p>
                    )}
                    <span className="mt-4 text-xs text-slate-500 group-hover:text-slate-300">
                      Click card to flip
                    </span>
                  </button>

                  {/* Controls */}
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setIsFlipped(false);
                        setCardIndex((i) =>
                          i === 0 ? flashcards.length - 1 : i - 1
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Prev
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setMastered((m) => ({
                          ...m,
                          [cardIndex]: !m[cardIndex],
                        }))
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                        mastered[cardIndex]
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                          : "border border-slate-800 bg-slate-950 text-slate-300 hover:text-white"
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {mastered[cardIndex] ? "Mastered" : "Mark Mastered"}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsFlipped(false);
                        setCardIndex((i) => (i + 1) % flashcards.length);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white"
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: QUIZ MODE */}
          {activeTab === "quiz" && (
            <div className="flex flex-1 flex-col">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  {quiz.length > 0
                    ? `Score: ${quizScore} / ${quiz.length} (${answeredCount} answered)`
                    : "Test yourself with 5 AI-generated multiple-choice questions."}
                </p>
                <div className="flex gap-2">
                  {quiz.length > 0 && answeredCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setAnswers({})}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleGenerateQuiz}
                    disabled={loadingQuiz || !material.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {loadingQuiz ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {quiz.length > 0 ? "New Quiz" : "Generate Quiz"}
                  </button>
                </div>
              </div>

              {quiz.length === 0 ? (
                <div className="flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-sm text-slate-500">
                  <Sparkles className="mb-2 h-8 w-8 text-slate-600" />
                  Click &ldquo;Generate Quiz&rdquo; to create a 5-question
                  practice test.
                </div>
              ) : (
                <div className="space-y-4 overflow-y-auto max-h-[420px] pr-1">
                  {quiz.map((q, qIdx) => {
                    const selected = answers[qIdx];
                    const isAnswered = selected !== undefined;

                    return (
                      <div
                        key={qIdx}
                        className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                      >
                        <p className="mb-3 text-sm font-semibold text-white">
                          {qIdx + 1}. {q.question}
                        </p>
                        <div className="space-y-2">
                          {q.options.map((opt, oIdx) => {
                            const isCorrect = oIdx === q.correctIndex;
                            const isChosen = selected === oIdx;

                            let optionStyle =
                              "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-indigo-500/60";
                            if (isAnswered) {
                              if (isCorrect) {
                                optionStyle =
                                  "border-emerald-500/60 bg-emerald-500/15 text-emerald-200";
                              } else if (isChosen) {
                                optionStyle =
                                  "border-rose-500/60 bg-rose-500/15 text-rose-200";
                              } else {
                                optionStyle =
                                  "border-slate-800/60 bg-slate-900/30 text-slate-500";
                              }
                            }

                            return (
                              <button
                                key={oIdx}
                                type="button"
                                disabled={isAnswered}
                                onClick={() =>
                                  setAnswers((prev) => ({
                                    ...prev,
                                    [qIdx]: oIdx,
                                  }))
                                }
                                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition sm:text-sm ${optionStyle}`}
                              >
                                <span>{opt}</span>
                                {isAnswered && isCorrect && (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                )}
                                {isAnswered && isChosen && !isCorrect && (
                                  <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {isAnswered && (
                          <p className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-xs leading-relaxed text-slate-300">
                            <span className="font-semibold text-indigo-300">
                              Explanation:{" "}
                            </span>
                            {q.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
