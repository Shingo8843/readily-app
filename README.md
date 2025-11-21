# Compliance Checker

A Next.js application that extracts compliance requirements from audit questionnaires and checks them against a Pinecone knowledge base using RAG (Retrieval-Augmented Generation).

## Features

- **PDF Upload**: Upload audit questionnaire PDFs
- **Question Extraction**: Automatically extracts and normalizes compliance requirements using LLM
- **RAG-based Checking**: Uses OpenAI embeddings and Pinecone vector search to find relevant policy snippets
- **Compliance Assessment**: LLM judges whether requirements are met, not met, or unclear
- **Evidence Display**: Shows best matching evidence with document ID, page number, and snippet

## Prerequisites

- Node.js 18+ and pnpm
- OpenAI API key
- Pinecone API key and index (named "compliance-index" by default)

## Setup

1. **Install dependencies:**

```bash
pnpm install
```

2. **Set up environment variables:**

Create a `.env.local` file in the root directory:

```env
OPENAI_API_KEY=your_openai_api_key_here
PINECONE_API_KEY=your_pinecone_api_key_here
PINECONE_INDEX_NAME=compliance-index
```

3. **Run the development server:**

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) to see the application.

## Usage

1. **Upload PDF**: Click or drag-and-drop a PDF file containing audit questions
2. **Review Questions**: The system extracts and displays all compliance requirements
3. **Run Check**: Click "Run Check" to evaluate each requirement against your Pinecone knowledge base
4. **View Results**: See compliance status, evidence documents, and reasoning for each requirement

## Architecture

### API Routes

- **`/api/upload-questions`**: Extracts text from PDF and uses LLM to structure questions
- **`/api/check-requirements`**: For each question:
  - Creates embedding using OpenAI `text-embedding-3-large`
  - Queries Pinecone index for top 5 matches
  - Uses LLM (GPT-4o-mini) to judge compliance status
  - Returns structured results with evidence

### Components

- **PDFUpload**: File upload component with drag-and-drop
- **QuestionList**: Displays extracted questions with "Run Check" button
- **ResultsTable**: Shows compliance check results in a table format

## Pinecone Index Requirements

Your Pinecone index should have metadata fields:
- `docId`: Document identifier (e.g., "GG.1508")
- `page`: Page number
- `text`: The text snippet/chunk

## Technology Stack

- **Next.js 16**: React framework
- **OpenAI**: Embeddings (`text-embedding-3-large`) and chat completions (`gpt-4o-mini`)
- **Pinecone**: Vector database for semantic search
- **pdf-parse**: PDF text extraction
- **TypeScript**: Type safety
- **Tailwind CSS**: Styling

## Deployment

This application is ready to deploy on Vercel. 

### Quick Deploy

1. **Push to GitHub** (if not already)
2. **Connect to Vercel:**
   - Go to [vercel.com](https://vercel.com)
   - Import your repository
   - Vercel will auto-detect Next.js settings

3. **Set Environment Variables** in Vercel dashboard:
   ```
   OPENAI_API_KEY=your_key
   PINECONE_API_KEY=your_key
   PINECONE_INDEX_NAME=compliance-index
   ```

4. **Deploy** - Vercel will build and deploy automatically

### Configuration Files

- ✅ `vercel.json` - Function timeout (60s) configured
- ✅ `next.config.ts` - Serverless optimizations configured
- ✅ All dependencies in `package.json`

See [VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md) for detailed deployment guide.

## License

MIT
