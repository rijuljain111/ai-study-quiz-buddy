interface GeminiContentPart {
  text?: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiContentPart[];
    };
  }>;
  error?: {
    message?: string;
    code?: number;
  };
}

export interface CallGeminiOptions {
  apiKey?: string;
  model?: string;
  systemInstruction: string;
  prompt: string;
  jsonOutput?: boolean;
  temperature?: number;
}

export class MissingApiKeyError extends Error {
  constructor() {
    super(
      "Please enter your own Google Gemini API key using the 'Add Gemini Key' button in the bottom-right corner."
    );
    this.name = "MissingApiKeyError";
  }
}

/**
 * BYOK server helper: calls Google Gemini exclusively with the visitor's own API key.
 * Never falls back to any server/owner GEMINI_API_KEY.
 */
export async function callGemini({
  apiKey,
  model,
  systemInstruction,
  prompt,
  jsonOutput = false,
  temperature = 0.4,
}: CallGeminiOptions): Promise<string> {
  const key = (apiKey ?? "").trim();
  if (!key) throw new MissingApiKeyError();

  const normalized = (model || "gemini-3.5-flash").trim().replace(/^models\//, "");
  const candidates =
    normalized === "gemini-3.5-flash"
      ? ["gemini-3.5-flash", "3.5-flash"]
      : normalized === "3.5-flash"
        ? ["3.5-flash", "gemini-3.5-flash"]
        : [normalized];

  let lastErr: Error = new Error("Gemini request failed.");
  for (const cand of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      cand
    )}:generateContent?key=${encodeURIComponent(key)}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          maxOutputTokens: 2048,
          ...(jsonOutput ? { responseMimeType: "application/json" } : {}),
        },
      }),
    });

    const data = (await response.json()) as GeminiResponse;
    if (response.ok) {
      const text = data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim();
      if (!text) throw new Error("Gemini returned an empty response. Please try again.");
      return text;
    }

    lastErr = new Error(
      data?.error?.message || `Gemini API request failed (${response.status})`
    );
    if (response.status !== 404) throw lastErr;
  }

  throw lastErr;
}
