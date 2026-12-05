# AI Study & Quiz Buddy

A full-stack **Next.js (App Router) + TypeScript + Tailwind CSS** study assistant powered by the **Google Gemini API**. Paste lecture notes or enter any topic to:

1. **Ask Tutor (Q&A):** Ask follow-up questions with 3 difficulty modes (`ELI5`, `Exam Prep`, `Deep Dive`).
2. **Flashcards:** Generate 6 interactive flip-cards with memory tips and a mastery tracker.
3. **Quiz Mode:** Take an auto-graded 5-question multiple-choice quiz with instant explanations.

## Security & API Key Protection

- `GEMINI_API_KEY` is read **only on the server** inside `src/lib/gemini.ts` and `src/app/api/study/route.ts`. It is never bundled into client-side code.
- `.gitignore` excludes all `.env*` files except `.env.example`.
- `src/lib/rateLimit.ts` limits requests to **15 per minute per IP** and caps input sizes (`12,000` chars for notes, `1,000` chars for questions) to protect your quota on public demos.

## Deploy to Vercel (Free Hosting)

1. Push `ai-study-quiz-buddy` to a GitHub repository.
2. Go to [vercel.com](https://vercel.com), click **Add New Project**, and import your repository.
3. In **Environment Variables**, add:
   - Name: `GEMINI_API_KEY`
   - Value: your key from [Google AI Studio](https://aistudio.google.com/apikey)
4. Click **Deploy**. Vercel will install dependencies and build the app automatically.

## Run Locally

Requires **Node.js 18+** (or 20+ LTS):

```bash
cp .env.example .env.local
# Edit .env.local and add your GEMINI_API_KEY

npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
