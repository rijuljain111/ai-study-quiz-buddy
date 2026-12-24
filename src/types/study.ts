export type StudyMode = "ask" | "flashcards" | "quiz";
export type DifficultyLevel = "beginner" | "exam" | "deep";

export interface CitationSource {
  source: string;
  snippet: string;
  score: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: CitationSource[];
}

export interface Flashcard {
  front: string;
  back: string;
  tip: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyApiRequest {
  mode: StudyMode;
  material: string;
  question?: string;
  difficulty?: DifficultyLevel;
  history?: ChatMessage[];
}
