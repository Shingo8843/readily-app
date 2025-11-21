import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { Pinecone } from "@pinecone-database/pinecone";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const pinecone = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY!,
});

interface Question {
  id: string;
  rawText: string;
  normalizedRequirement: string;
}

interface Snippet {
  docId: string;
  page: number;
  text: string;
  category?: string;
  filename?: string;
}

interface CheckResult {
  questionId: string;
  status: "met" | "not_met" | "unclear";
  bestEvidence: {
    docId: string;
    page: number;
    snippet: string;
  } | null;
  reasoning: string;
}

// Configure function timeout for Vercel (Next.js 13.5+)
export const maxDuration = 300; // 5 minutes (300 seconds)
export const dynamic = 'force-dynamic';

const auditJudgeSystemPrompt = `You are a compliance auditor. Your job is to determine if a requirement is met by existing policy documents.

You will receive:
1. A requirement to check
2. Several candidate policy snippets from the knowledge base

Your task:
- Determine if the requirement is DIRECTLY satisfied by any of the snippets
- Be reasonable - if a snippet contains language that addresses the requirement (even if worded slightly differently), mark it as "met"
- Do NOT generate new answers or explanations
- Only use the provided snippets as evidence
- If a snippet clearly satisfies the requirement, mark as "met" and select that snippet
- If no snippet satisfies it, mark as "not_met"
- If it's ambiguous, mark as "unclear"

Output ONLY valid JSON in this exact format:
{
  "status": "met" | "not_met" | "unclear",
  "bestEvidence": { "docId": string, "page": number, "snippet": string } | null,
  "reasoning": string
}

CRITICAL RULES:
- If "status" is "met", you MUST provide "bestEvidence" with all three fields: "docId", "page", and "snippet"
- The "docId" must match exactly one of the docIds from the provided snippets
- The "page" must match the page number from that snippet
- The "snippet" must be the exact text from that snippet (you can include the relevant portion)
- If "status" is "not_met" or "unclear", set "bestEvidence" to null
- "reasoning": Brief explanation of why it's met/not_met/unclear (1-2 sentences max)`;

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  console.log("[check-requirements] Starting compliance check");
  
  try {
    const body = await request.json();
    const { questions } = body as { questions: Question[] };

    if (!questions || !Array.isArray(questions)) {
      console.error("[check-requirements] Invalid request: questions array required");
      return NextResponse.json(
        { error: "Invalid request: questions array required" },
        { status: 400 }
      );
    }

    console.log(`[check-requirements] Processing ${questions.length} questions`);
    const indexName = process.env.PINECONE_INDEX_NAME || "compliance-index";
    console.log(`[check-requirements] Using Pinecone index: ${indexName}`);
    const index = pinecone.index(indexName);
    const results: CheckResult[] = [];

    // Process questions in parallel batches for better performance
    // Increased batch size for better throughput (OpenAI can handle concurrent requests)
    const BATCH_SIZE = 10; // Process 10 questions in parallel
    const batches: Question[][] = [];
    for (let i = 0; i < questions.length; i += BATCH_SIZE) {
      batches.push(questions.slice(i, i + BATCH_SIZE));
    }

    console.log(`[check-requirements] Processing ${questions.length} questions in ${batches.length} batches of ${BATCH_SIZE}`);

    // Process batches sequentially, but questions within each batch in parallel
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];
      console.log(`[check-requirements] Processing batch ${batchIndex + 1}/${batches.length} (${batch.length} questions)`);
      
      // Process all questions in this batch in parallel
      const batchResults = await Promise.all(
        batch.map(async (question, batchItemIndex) => {
          const globalIndex = batchIndex * BATCH_SIZE + batchItemIndex;
          const questionStartTime = Date.now();
          console.log(`[check-requirements] Processing question ${globalIndex + 1}/${questions.length}: ${question.id}`);
          console.log(`[check-requirements] Question ${question.id} - Raw: "${question.rawText.substring(0, 100)}..."`);
          console.log(`[check-requirements] Question ${question.id} - Normalized: "${question.normalizedRequirement}"`);
          
          try {
        // Step A: Create embedding
        console.log(`[check-requirements] Question ${question.id} - Step A: Creating embedding...`);
        const embeddingStartTime = Date.now();
        // Using text-embedding-3-small with 384 dimensions to match Pinecone index
        // Using batch API for better performance when processing multiple questions
        const embeddingResponse = await openai.embeddings.create({
          model: "text-embedding-3-small",
          input: question.normalizedRequirement,
          dimensions: 384, // Match the Pinecone index dimension
        }, {
          timeout: 30000, // 30s timeout for embedding
        });
        const embeddingDuration = Date.now() - embeddingStartTime;
        console.log(`[check-requirements] Question ${question.id} - Embedding created in ${embeddingDuration}ms`);
        console.log(`[check-requirements] Question ${question.id} - Embedding usage: ${JSON.stringify(embeddingResponse.usage)}`);

        const embedding = embeddingResponse.data[0].embedding;
        console.log(`[check-requirements] Question ${question.id} - Embedding dimension: ${embedding.length}`);

        // Step B: Query Pinecone index
        console.log(`[check-requirements] Question ${question.id} - Step B: Querying Pinecone index...`);
        const pineconeStartTime = Date.now();
        const queryResponse = await index.query({
          vector: embedding,
          topK: 10, // Increased to get more relevant matches
          includeMetadata: true,
        });
        const pineconeDuration = Date.now() - pineconeStartTime;
        console.log(`[check-requirements] Question ${question.id} - Pinecone query completed in ${pineconeDuration}ms`);
        console.log(`[check-requirements] Question ${question.id} - Found ${queryResponse.matches.length} matches`);
        
        // Log match scores
        queryResponse.matches.forEach((match, idx) => {
          console.log(`[check-requirements] Question ${question.id} - Match ${idx + 1}: score=${match.score?.toFixed(4)}, id=${match.id}`);
        });

        // Step C: Format snippets
        // Extract page number from text if available (e.g., "Page 1 of 72")
        const extractPageNumber = (text: string): number => {
          const pageMatch = text.match(/Page\s+(\d+)\s+of\s+\d+/i);
          return pageMatch ? parseInt(pageMatch[1], 10) : 0;
        };

        // Extract document title from text (e.g., "Policy: GG.1508 \nTitle: Authorization and Processing of Referrals")
        const extractDocumentTitle = (text: string, filename: string): string => {
          // Try to find "Policy: X.XXXX" and "Title: ..." pattern
          const policyMatch = text.match(/Policy:\s*([A-Z]+\.[\d.]+)/i);
          const titleMatch = text.match(/Title:\s*([^\n]+)/i);
          
          if (policyMatch && titleMatch) {
            return `${policyMatch[1]}: ${titleMatch[1].trim()}`;
          }
          
          // Fallback: try to extract from filename pattern (e.g., "GG.1508_CEO20250206_v20250201.pdf")
          const filenameMatch = filename.match(/^([A-Z]+\.[\d.]+)/);
          if (filenameMatch) {
            return filenameMatch[1];
          }
          
          return filename || "Unknown Document";
        };

        console.log(`[check-requirements] Question ${question.id} - Step C: Formatting snippets...`);
        const snippets: Snippet[] = queryResponse.matches
          .filter((match) => match.metadata)
          .map((match, idx) => {
            const metadata = match.metadata || {};
            const text = (metadata.text as string) || "";
            const filename = (metadata.filename as string) || "";
            
            // Extract document title and use it as docId
            const docTitle = extractDocumentTitle(text, filename);
            const docId = docTitle;
            
            // Extract page from metadata.page, or from text, or use chunk_index as fallback
            const page = 
              (metadata.page as number) || 
              extractPageNumber(text) || 
              ((metadata.chunk_index as number) ?? 0);

            console.log(`[check-requirements] Question ${question.id} - Snippet ${idx + 1}: docId="${docId}", page=${page}, textLength=${text.length}`);
            
            return {
              docId,
              page,
              text,
              category: metadata.category as string | undefined,
              filename,
            };
          })
          .filter((s) => s.docId && s.text);
        
        console.log(`[check-requirements] Question ${question.id} - Formatted ${snippets.length} valid snippets`);
        
        // Log snippet details for debugging
        if (snippets.length > 0) {
          console.log(`[check-requirements] Question ${question.id} - Snippet details:`);
          snippets.forEach((s, idx) => {
            console.log(`[check-requirements] Question ${question.id} -   Snippet ${idx + 1}: docId="${s.docId}", page=${s.page}, textPreview="${s.text.substring(0, 100)}..."`);
          });
        } else {
          console.warn(`[check-requirements] Question ${question.id} - WARNING: No snippets found! This will likely result in "not_met"`);
        }

        // Step D: Send requirement + retrieved chunks to LLM
        console.log(`[check-requirements] Question ${question.id} - Step D: Sending to LLM for judgment...`);
        const llmStartTime = Date.now();
        const llmPayload = {
          requirement: question.normalizedRequirement,
          snippets: snippets.map(s => ({
            docId: s.docId,
            page: s.page,
            text: s.text,
          })),
        };
        console.log(`[check-requirements] Question ${question.id} - LLM payload: requirement length=${question.normalizedRequirement.length}, snippets=${snippets.length}`);
        console.log(`[check-requirements] Question ${question.id} - Requirement: "${question.normalizedRequirement}"`);
        if (snippets.length > 0) {
          console.log(`[check-requirements] Question ${question.id} - Snippets being sent to LLM:`);
          llmPayload.snippets.forEach((s, idx) => {
            console.log(`[check-requirements] Question ${question.id} -   Snippet ${idx + 1}: docId="${s.docId}", page=${s.page}, text="${s.text.substring(0, 150)}..."`);
          });
        }
        
        const completion = await openai.chat.completions.create({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: auditJudgeSystemPrompt },
            {
              role: "user",
              content: JSON.stringify(llmPayload, null, 2),
            },
          ],
        });
        const llmDuration = Date.now() - llmStartTime;
        console.log(`[check-requirements] Question ${question.id} - LLM response received in ${llmDuration}ms`);
        console.log(`[check-requirements] Question ${question.id} - LLM usage: ${JSON.stringify(completion.usage)}`);

        const responseContent = completion.choices[0]?.message?.content;
        if (!responseContent) {
          console.error(`[check-requirements] Question ${question.id} - LLM returned empty response`);
          return {
            questionId: question.id,
            status: "unclear" as const,
            bestEvidence: null,
            reasoning: "Failed to get LLM response",
          };
        }
        
        console.log(`[check-requirements] Question ${question.id} - LLM response length: ${responseContent.length} characters`);
        console.log(`[check-requirements] Question ${question.id} - Full LLM response:`, responseContent);

        // Parse LLM response
        let decision: CheckResult;
        try {
          const parsed = JSON.parse(responseContent);
          console.log(`[check-requirements] Question ${question.id} - Parsed LLM response:`, JSON.stringify(parsed, null, 2));
          console.log(`[check-requirements] Question ${question.id} - Status from LLM: "${parsed.status}"`);
          console.log(`[check-requirements] Question ${question.id} - bestEvidence type: ${typeof parsed.bestEvidence}, value:`, parsed.bestEvidence);
          
          // Ensure bestEvidence structure is correct
          let bestEvidence = null;
          if (parsed.bestEvidence && typeof parsed.bestEvidence === 'object' && parsed.bestEvidence !== null) {
            const rawEvidence = parsed.bestEvidence;
            console.log(`[check-requirements] Question ${question.id} - Raw evidence object:`, JSON.stringify(rawEvidence, null, 2));
            
            // Try to match the docId from snippets if it doesn't match exactly
            let matchedDocId = rawEvidence.docId || "";
            let matchedPage = rawEvidence.page || 0;
            let matchedSnippet = rawEvidence.snippet || "";
            
            // If docId doesn't match any snippet, try to find a close match
            const snippetDocIds = snippets.map(s => s.docId);
            if (matchedDocId && !snippetDocIds.includes(matchedDocId)) {
              console.warn(`[check-requirements] Question ${question.id} - docId "${matchedDocId}" doesn't match any snippet docIds`);
              console.warn(`[check-requirements] Question ${question.id} - Available docIds:`, snippetDocIds);
              // Try to find a partial match
              const partialMatch = snippetDocIds.find(id => id.includes(matchedDocId) || matchedDocId.includes(id));
              if (partialMatch) {
                console.log(`[check-requirements] Question ${question.id} - Found partial match: "${partialMatch}"`);
                matchedDocId = partialMatch;
              }
            }
            
            bestEvidence = {
              docId: matchedDocId,
              page: matchedPage,
              snippet: matchedSnippet,
            };
            
            console.log(`[check-requirements] Question ${question.id} - Processed evidence: docId="${bestEvidence.docId}", page=${bestEvidence.page}, snippetLength=${bestEvidence.snippet.length}`);
            
            // Only set if all required fields are present
            if (!bestEvidence.docId || !bestEvidence.snippet) {
              console.warn(`[check-requirements] Question ${question.id} - Evidence validation failed: docId="${bestEvidence.docId}", snippet="${bestEvidence.snippet.substring(0, 50)}..."`);
              bestEvidence = null;
            } else {
              console.log(`[check-requirements] Question ${question.id} - Evidence validation passed`);
            }
          } else {
            console.log(`[check-requirements] Question ${question.id} - No bestEvidence or invalid type`);
          }
          
          // Log if status is "met" but no evidence
          if (parsed.status === "met" && !bestEvidence) {
            console.error(`[check-requirements] Question ${question.id} - WARNING: Status is "met" but bestEvidence is null!`);
            console.error(`[check-requirements] Question ${question.id} - This suggests the LLM returned "met" but evidence validation failed`);
            console.error(`[check-requirements] Question ${question.id} - Raw parsed.bestEvidence:`, parsed.bestEvidence);
          }
          
          // Log if status is "not_met" but we have snippets
          if (parsed.status === "not_met" && snippets.length > 0) {
            console.log(`[check-requirements] Question ${question.id} - Status is "not_met" with ${snippets.length} snippets available`);
            console.log(`[check-requirements] Question ${question.id} - This might indicate snippets are not relevant or LLM is being too strict`);
          }
          
          decision = {
            questionId: question.id,
            status: parsed.status || "unclear",
            bestEvidence,
            reasoning: parsed.reasoning || "",
          };
          
          console.log(`[check-requirements] Question ${question.id} - Final decision: status=${decision.status}, hasEvidence=${!!decision.bestEvidence}`);
          if (decision.bestEvidence) {
            console.log(`[check-requirements] Question ${question.id} - Evidence: docId="${decision.bestEvidence.docId}", page=${decision.bestEvidence.page}`);
          }
        } catch (parseError) {
          console.error(`[check-requirements] Question ${question.id} - Failed to parse LLM response:`, parseError);
          console.error(`[check-requirements] Question ${question.id} - Response content:`, responseContent);
          decision = {
            questionId: question.id,
            status: "unclear",
            bestEvidence: null,
            reasoning: `Failed to parse LLM response: ${parseError}`,
          };
        }

            const questionDuration = Date.now() - questionStartTime;
            console.log(`[check-requirements] Question ${question.id} - Completed in ${questionDuration}ms`);
            return decision;
          } catch (error) {
            const questionDuration = Date.now() - questionStartTime;
            console.error(`[check-requirements] Question ${question.id} - Error after ${questionDuration}ms:`, error);
            if (error instanceof Error) {
              console.error(`[check-requirements] Question ${question.id} - Error name:`, error.name);
              console.error(`[check-requirements] Question ${question.id} - Error message:`, error.message);
              console.error(`[check-requirements] Question ${question.id} - Error stack:`, error.stack);
            }
            return {
              questionId: question.id,
              status: "unclear" as const,
              bestEvidence: null,
              reasoning: `Error: ${error instanceof Error ? error.message : String(error)}`,
            };
          }
        })
      );
      
      // Add batch results to main results array
      results.push(...batchResults);
      console.log(`[check-requirements] Batch ${batchIndex + 1} completed. Total results: ${results.length}/${questions.length}`);
    }

    const totalDuration = Date.now() - startTime;
    console.log(`[check-requirements] Completed processing ${questions.length} questions in ${totalDuration}ms`);
    console.log(`[check-requirements] Results summary:`, results.map(r => ({ id: r.questionId, status: r.status, hasEvidence: !!r.bestEvidence })));
    return NextResponse.json({ results });
  } catch (error) {
    const totalDuration = Date.now() - startTime;
    console.error(`[check-requirements] Fatal error after ${totalDuration}ms:`, error);
    if (error instanceof Error) {
      console.error("[check-requirements] Error name:", error.name);
      console.error("[check-requirements] Error message:", error.message);
      console.error("[check-requirements] Error stack:", error.stack);
    }
    return NextResponse.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

