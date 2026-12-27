import { NextRequest, NextResponse } from "next/server";
import { callGemini, MissingApiKeyError } from "@/lib/gemini";
import { checkRateLimit } from "@/lib/rateLimit";
import type {
  DifficultyLevel,
  Flashcard,
  QuizQuestion,
  StudyApiRequest,
} from "@/types/study";

const MAX_MATERIAL_LENGTH = 24_000;
const MAX_QUESTION_LENGTH = 1_000;

const DIFFICULTY_GUIDANCE: Record<DifficultyLevel, string> = {
  beginner:
    "Explain in simple, beginner-friendly language with everyday analogies (ELI5 style). Avoid unexplained jargon.",
  exam: "Focus on key definitions, high-yield exam facts, common pitfalls, and concise structured points.",
  deep: "Provide a rigorous, technical, university-level explanation including edge cases and underlying mechanisms.",
};

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return req.headers.get("x-real-ip") || "unknown";
}

function parseJsonResponse<T>(raw: string): T {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned) as T;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const limit = checkRateLimit(ip);

  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many requests. Please wait ${limit.retryAfterSeconds}s before trying again.`,
      },
      { status: 429 }
    );
  }

  let body: StudyApiRequest;
  try {
    body = (await req.json()) as StudyApiRequest;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const material = body.material?.trim() ?? "";
  if (!material) {
    return NextResponse.json(
      { error: "Please enter a topic or paste your study notes first." },
      { status: 400 }
    );
  }
  if (material.length > MAX_MATERIAL_LENGTH) {
    return NextResponse.json(
      {
        error: `Study material is too long (max ${MAX_MATERIAL_LENGTH.toLocaleString()} characters).`,
      },
      { status: 400 }
    );
  }

  const userApiKey = req.headers.get("x-gemini-api-key") || "";
  const userModel = req.headers.get("x-gemini-model") || undefined;

  const difficulty: DifficultyLevel = body.difficulty ?? "exam";
  const levelGuide =
    DIFFICULTY_GUIDANCE[difficulty] ?? DIFFICULTY_GUIDANCE.exam;

  try {
    if (body.mode === "ask") {
      const question = body.question?.trim() ?? "";
      if (!question) {
        return NextResponse.json(
          { error: "Please enter a question to ask your Study Buddy." },
          { status: 400 }
        );
      }
      if (question.length > MAX_QUESTION_LENGTH) {
        return NextResponse.json(
          {
            error: `Question is too long (max ${MAX_QUESTION_LENGTH} characters).`,
          },
          { status: 400 }
        );
      }

      const recentHistory = (body.history ?? [])
        .slice(-6)
        .map((m) => `${m.role === "user" ? "Student" : "Tutor"}: ${m.content}`)
        .join("\n");

      const prompt = [
        `Study Material / Topic:\n"""\n${material}\n"""`,
        recentHistory ? `Recent Conversation:\n${recentHistory}` : "",
        `Student Question: ${question}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const answer = await callGemini({
        apiKey: userApiKey,
        model: userModel,
        systemInstruction: `You are an encouraging, accurate AI Study Buddy. ${levelGuide} Ground your answer in the student's provided study material when relevant, cite matching [Source: filename] tags inline when present, and use clear bullet points or short paragraphs.`,
        prompt,
        temperature: 0.4,
      });

      return NextResponse.json({ answer });
    }

    if (body.mode === "flashcards") {
      const raw = await callGemini({
        apiKey: userApiKey,
        model: userModel,
        systemInstruction: `You are an expert study coach. ${levelGuide} Return ONLY a valid JSON array of 6 flashcards. Each item must have exact keys: "front" (concise question or term), "back" (clear, accurate answer), and "tip" (a short memory trick or exam hint).`,
        prompt: `Create 6 high-yield flashcards from this study material or topic:\n\n${material}`,
        jsonOutput: true,
        temperature: 0.3,
      });

      const flashcards = parseJsonResponse<Flashcard[]>(raw);
      if (!Array.isArray(flashcards) || flashcards.length === 0) {
        throw new Error("Could not generate valid flashcards.");
      }

      return NextResponse.json({ flashcards });
    }

    if (body.mode === "quiz") {
      const raw = await callGemini({
        apiKey: userApiKey,
        model: userModel,
        systemInstruction: `You are an expert exam writer. ${levelGuide} Return ONLY a valid JSON array of 5 multiple-choice questions. Each item must have exact keys: "question" (string), "options" (array of exactly 4 distinct answer strings), "correctIndex" (integer 0 to 3), and "explanation" (1-2 sentences explaining why the correct option is right).`,
        prompt: `Create a 5-question multiple-choice quiz based on this study material or topic:\n\n${material}`,
        jsonOutput: true,
        temperature: 0.3,
      });

      const questions = parseJsonResponse<QuizQuestion[]>(raw);
      if (!Array.isArray(questions) || questions.length === 0) {
        throw new Error("Could not generate valid quiz questions.");
      }

      return NextResponse.json({ questions });
    }

    return NextResponse.json(
      { error: "Unsupported study mode." },
      { status: 400 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    const status = err instanceof MissingApiKeyError ? 401 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
