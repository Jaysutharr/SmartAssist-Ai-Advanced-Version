# SmartAssist AI

## 🚀 Live Demo

**Try SmartAssist AI here:**  
https://smartassist-ai-advanced-version.onrender.com

**SmartAssist AI** is an AI-powered productivity and learning workspace built around Google Gemini. Instead of putting every task into one general chatbot, it brings together focused assistants for everyday conversations, studying, coding, document Q&A, voice interaction, and web research.

The application has a browser-based interface and a Node.js/Express backend. Gemini powers the AI features, while Supabase can optionally provide authentication and cloud persistence.

## Features

### 1. AI Chat
- Chat with Google Gemini from the main dashboard or an active conversation.
- Attach supported files to a conversation for contextual assistance.
- Keep and revisit conversation sessions through the app's chat interface.

### 2. Study Assistant
- Ask for explanations of academic topics.
- Set a subject/topic and choose a comprehension level.
- Generate multiple-choice practice questions.
- Submit answers and review quiz results.
- Track study activity and academic progress.

### 3. Code Assistant
- Work with code in a dedicated editor.
- Request code explanations, debugging help, code generation, and improvements.
- Review proposed corrections and a diff-style view.
- Copy corrected code.
- Test JavaScript and Python code in the available browser-side sandbox flows.
- Save and revisit coding sessions.

### 4. Chat with PDF
- Upload a PDF or import one from a URL.
- Extract and index document text for question answering.
- Ask questions about the selected document and view suggested questions.
- Search using a combination of semantic/vector similarity and keyword scoring.
- View, download, replace, re-index, and delete documents.
- Review document conversation history.

> **PDF note:** The current implementation relies on extractable PDF text. Scanned or image-only PDFs need OCR before their contents can be indexed reliably.

### 5. Voice Assistant
- Start a live voice conversation using the Gemini Live integration.
- View the conversation transcript.
- Configure voice, speaking pace, interruption sensitivity, and audio output preferences.
- Mute the microphone, interrupt the assistant, and end a session.
- Review saved voice sessions.

### 6. Web Search Assistant
- Run quick web searches or a deeper research workflow.
- Synthesize search results into an AI-generated answer.
- Review the source links and suggested follow-up questions.
- Copy or export research notes from the interface.

Web search requires a search-provider API key: Tavily is preferred when configured; Brave Search is supported as an alternative.

### 7. Accounts and Profile
- Optional email/password sign-up, sign-in, and password-reset flows through Supabase Auth.
- Profile and avatar management.
- Optional Supabase persistence for supported user data, including chat, study, PDF, and code-related records.

Without Supabase credentials, the application can run without the real-account provider; account and cloud-persistence functionality will not be fully available.

### 8. Interface
- Separate workspaces for the application's main tools.
- Light and dark appearance options.
- Responsive dashboard-style layouts and conversation history interfaces.

## Technology Stack

| Layer | Technologies |
|---|---|
| AI models | Google Gemini via the `@google/genai` SDK |
| Backend | Node.js, Express |
| Frontend | HTML, CSS, JavaScript |
| Authentication and optional cloud data | Supabase (`@supabase/supabase-js`) |
| PDF processing | `pdf-parse` and custom PDF retrieval/QA services |
| File uploads | Multer |
| Web research | Tavily Search API or Brave Search API |
| Live voice | Gemini Live API with browser audio streaming |
| Local configuration | `dotenv` |

## Project Structure

```text
smartassist-ai/
├── 01_main_chat_dashboard/   # Main chat dashboard UI
├── 02_active_conversation/   # Active chat UI
├── 03_study_assistant/       # Study and quiz UI
├── 04_code_assistant/        # Coding workspace UI
├── 05_chat_with_pdf/         # PDF chat workspace UI
├── 06_settings/              # Settings UI
├── 07_welcome/               # Welcome/entry screen
├── 08_sign_up/               # Registration UI
├── 09_sign_in/               # Login UI
├── 10_forgot_password/       # Password reset UI
├── 11_voice_assistant/       # Voice assistant UI
├── 12_web_search/            # Web research UI
├── assets/                   # Shared visual assets
├── data/                     # Local JSON-backed application data
├── uploads/                  # Runtime uploads and stored files
├── server.js                 # Express server and API routes
├── chat-composer.js          # Main chat interactions
├── study-assistant.js        # Study assistant frontend logic
├── code-assistant.js         # Code assistant frontend logic
├── code-service.js           # Code session persistence helpers
├── chat-with-pdf.js          # PDF workspace frontend logic
├── pdf-rag-service.js        # PDF parsing, chunking, retrieval and answers
├── voice-assistant.js        # Voice assistant frontend logic
├── voice-live-service.js     # Gemini Live voice service
├── web-search-service.js     # Search provider integration and synthesis
├── supabase-client.js        # Supabase client and profile operations
├── supabase_*_setup.sql      # Optional Supabase schema scripts
├── package.json
└── .env.example
```

## Requirements

- Node.js and npm
- A Google Gemini API key
- Optional: a Supabase project for real authentication and cloud persistence
- Optional: a Tavily or Brave Search API key for web research

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Jaysutharr/smartassist-ai-advanced-version.git
cd smartassist-ai-advanced-version
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a local `.env` file in the project root by copying `.env.example`.

On macOS/Linux:

```bash
cp .env.example .env
```

On Windows Command Prompt:

```cmd
copy .env.example .env
```

Open `.env` and set your own credentials:

```dotenv
GEMINI_API_KEY=your_new_gemini_api_key
PORT=3000
GEMINI_MODEL=gemini-flash-latest

# Optional: enable Supabase authentication and cloud persistence
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key

# Optional: enable web search (configure at least one provider)
TAVILY_API_KEY=your_tavily_api_key
# BRAVE_SEARCH_API_KEY=your_brave_search_api_key
```

- Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey).
- Create a Supabase project at [Supabase](https://supabase.com/) if you want account and cloud-data features.
- Get a Tavily key from [Tavily](https://tavily.com/) or a Brave Search key from [Brave Search API](https://brave.com/search/api/) if you want web search.

Keep `.env` private. Never commit real API keys, access tokens, service-role keys, or other credentials.

### 4. Configure Supabase (optional)

If you enable Supabase, run the SQL setup scripts in the Supabase SQL Editor as needed for the features you plan to use:

- `supabase_profiles_setup.sql`
- `supabase_chat_setup.sql`
- `supabase_study_setup.sql`
- `supabase_code_setup.sql`
- `supabase_pdf_setup.sql`

Review the SQL and your Supabase Row Level Security policies before using the application with real user data. The Supabase features are optional; they require the matching project configuration and schema.

### 5. Start the application

Production-style start:

```bash
npm start
```

Development mode with Node's watch mode:

```bash
npm run dev
```

Open the local application at:

```text
http://localhost:3000
```

The root page redirects to the welcome screen. The server also exposes a health endpoint at `/api/health`.

## Configuration Reference

| Variable | Required | Purpose |
|---|---:|---|
| `GEMINI_API_KEY` | Yes for AI features | Authenticates requests to Google Gemini |
| `PORT` | No | Express server port; defaults to `3000` |
| `GEMINI_MODEL` | No | Gemini model selection; the example uses `gemini-flash-latest` |
| `SUPABASE_URL` | No | Supabase project URL |
| `SUPABASE_ANON_KEY` | No | Supabase public anon key used by the app's Supabase integration |
| `TAVILY_API_KEY` | No | Enables Tavily-powered web search |
| `BRAVE_SEARCH_API_KEY` | No | Alternative Brave Search provider |

For web search, configure at least one of `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY`. The search service selects Tavily when its key is configured; otherwise it can use Brave.

## Data and Storage Notes

- The project includes local JSON data stores and an `uploads/` directory for runtime files.
- Supabase synchronization is optional and applies to supported data types when the provider and required database tables are configured.
- Uploaded documents and user-generated content may contain private information. Protect the server, storage directory, database, and backups accordingly.
- Do not include real `.env` files, personal uploads, runtime data, or `node_modules/` in source-control commits.

## Troubleshooting

**Gemini requests fail**
- Confirm `GEMINI_API_KEY` is set in the root `.env` file.
- Check that the key is active and has access to the selected Gemini model.
- Check the server terminal for API quota, model, or authentication errors.

**Web search is unavailable**
- Configure `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY`.
- Restart the server after changing `.env`.
- Check the web-search status shown in the app.

**Supabase sign-in or persistence is unavailable**
- Confirm `SUPABASE_URL` and `SUPABASE_ANON_KEY` are correct.
- Confirm the relevant SQL setup script has been applied.
- Check Supabase Auth settings and Row Level Security policies.

**A PDF cannot be searched**
- Confirm it is a valid PDF and contains selectable/extractable text.
- Image-only or scanned PDFs require OCR, which is not implemented as part of the current PDF text extraction flow.

## Development and Tests

The repository contains feature-specific test scripts for areas such as chat, study, code assistance, PDF retrieval, settings, sign-up, voice, and web search. The `package.json` currently defines `start` and `dev` scripts; it does not define a single `npm test` command. Review each test script before running it and ensure the required local services and environment variables are configured.

## Security

- Store credentials only in `.env` or your hosting provider's secret/environment-variable settings.
- Keep `.env` excluded from Git.
- Use a new Gemini API key if a previous key was exposed.
- Do not publish private uploads, user avatars, database dumps, logs containing credentials, or local runtime data.
- Before deploying publicly, review authentication, authorization, upload validation, rate limits, CORS, logging, and Supabase Row Level Security for your deployment environment.

## Current Scope

SmartAssist AI is an evolving project. The README describes the features and integrations present in this repository. Some capabilities depend on external API credentials and optional Supabase setup; availability may differ between local and deployed environments.

## License

No license file was identified in the project. Unless a license is added to the repository, all rights remain with the copyright holder and reuse is not automatically granted.
