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
  systemInstruction: string;
  prompt: string;
  jsonOutput?: boolean;
  temperature?: number;
}

/**
 * Calls the Google Gemini API strictly from the server using GEMINI_API_KEY.
 * Never import this module in Client Components.
 */
export async function callGemini({
  systemInstruction,
  prompt,
  jsonOutput = false,
  temperature = 0.4,
}: CallGeminiOptions): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it to .env.local (local) or Vercel Environment Variables (production)."
    );
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature,
        maxOutputTokens: 2048,
        ...(jsonOutput ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });

  const data = (await response.json()) as GeminiResponse;

  if (!response.ok) {
    const message =
      data?.error?.message || `Gemini API request failed (${response.status})`;
    throw new Error(message);
  }

  const text = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!text) {
    throw new Error("Gemini returned an empty response. Please try again.");
  }

  return text;
}
