# Muthu Saravanan: portfolio with a Gemini RAG chatbot

## Run it
1. Install Node.js 22 or newer.
2. Get an API key from https://aistudio.google.com/apikey
3. Copy `.env.example` to `.env` and paste the key after `GEMINI_API_KEY=`
4. Run `npm start` and open http://localhost:3000

Without a key the chat still works, using keyword matching, and says so.

## How the chatbot works
1. `data/knowledge.json` holds your resume as short passages.
2. `lib/rag.js` embeds them with Gemini, finds the 3 closest to each question,
   and asks Gemini to answer from those passages only.
3. `api/chat.js` validates and rate-limits requests. The key stays on the server.

## Deploy on Vercel
Push this folder to a GitHub repository, import it at vercel.com (framework
preset: Other), and add `GEMINI_API_KEY` under Environment Variables.

## Update the content
Edit `data/knowledge.json` (what the bot knows) and `public/index.html`
(what the page shows). Keep the two in step.

## Chat controls
Answers stream in as they are written. **Stop** or Esc cancels one, **Try again**
resends after a failure, and the conversation survives a page reload in the same tab.
