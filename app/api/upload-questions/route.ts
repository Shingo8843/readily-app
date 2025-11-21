import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Configure function timeout for Vercel (Next.js 13.5+)
export const maxDuration = 300; // 5 minutes (300 seconds)
export const dynamic = 'force-dynamic';

interface Question {
  id: string;
  rawText?: string;
  raw_text?: string; // Support snake_case from LLM
  normalizedRequirement?: string;
  normalized_requirement?: string; // Support snake_case from LLM
}

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  console.log("[upload-questions] Starting PDF upload and question extraction");
  
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      console.error("[upload-questions] No file provided in request");
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    console.log(`[upload-questions] Received file: ${file.name}, size: ${file.size} bytes, type: ${file.type}`);

    // Step A: Extract PDF text
    console.log("[upload-questions] Step A: Extracting text from PDF...");
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    console.log(`[upload-questions] PDF buffer size: ${buffer.length} bytes`);
    
    // Use dynamic import for serverless compatibility
    let extractedText: string;
    try {
      // Import pdf-parse dynamically
      const pdfParseModule = await import("pdf-parse");
      console.log("[upload-questions] PDFParse imported successfully");
      
      // Handle different pdf-parse API versions
      let pdfData: any;
      if (pdfParseModule.PDFParse) {
        // Class-based API (v2.4.5+)
        const pdfParser = new pdfParseModule.PDFParse({ data: buffer });
        const textResult = await pdfParser.getText();
        pdfData = { text: textResult.text };
        await pdfParser.destroy();
      } else {
        // Function-based API (older versions or default export)
        const pdfParseFn = (pdfParseModule as any).default || pdfParseModule;
        pdfData = await pdfParseFn(buffer);
      }
      
      extractedText = pdfData.text;
      console.log(`[upload-questions] Extracted text length: ${extractedText.length} characters`);
      console.log(`[upload-questions] Extracted text preview (first 200 chars): ${extractedText.substring(0, 200)}...`);
    } catch (pdfParseError) {
      console.error("[upload-questions] pdf-parse failed, error:", pdfParseError);
      throw new Error(`Failed to parse PDF: ${pdfParseError instanceof Error ? pdfParseError.message : String(pdfParseError)}`);
    }

    if (!extractedText || extractedText.trim().length === 0) {
      console.error("[upload-questions] Extracted text is empty");
      return NextResponse.json(
        { error: "Could not extract text from PDF" },
        { status: 400 }
      );
    }

    // Step B: Ask LLM to return structured questions
    console.log("[upload-questions] Step B: Sending text to LLM for question extraction...");
    const systemPrompt = `Extract each compliance requirement in this questionnaire.
Return a JSON object with a "questions" array. Each question should have:
- id: A unique identifier like "Q1", "Q2", etc.
- rawText: The original question text as it appears in the document
- normalizedRequirement: A normalized version of the requirement

Example format:
{
  "questions": [
    {
      "id": "Q1",
      "rawText": "Does the P&P state that the MCP must respond to retrospective requests no longer than 14 calendar days from receipt?",
      "normalizedRequirement": "The MCP must respond to retrospective requests within 14 calendar days of receipt."
    }
  ]
}

Return ONLY valid JSON, no explanations.`;

    const llmStartTime = Date.now();
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Extract compliance requirements from this questionnaire:\n\n${extractedText}`,
        },
      ],
    });
    const llmDuration = Date.now() - llmStartTime;
    console.log(`[upload-questions] LLM response received in ${llmDuration}ms`);
    console.log(`[upload-questions] LLM usage: ${JSON.stringify(completion.usage)}`);

    const responseContent = completion.choices[0]?.message?.content;
    if (!responseContent) {
      console.error("[upload-questions] LLM returned empty response");
      return NextResponse.json(
        { error: "Failed to get response from LLM" },
        { status: 500 }
      );
    }
    console.log(`[upload-questions] LLM response length: ${responseContent.length} characters`);
    console.log(`[upload-questions] LLM response preview: ${responseContent.substring(0, 300)}...`);

    // Parse the JSON response
    console.log("[upload-questions] Parsing LLM JSON response...");
    let questions: Question[];
    try {
      const parsed = JSON.parse(responseContent);
      console.log(`[upload-questions] Parsed JSON structure: ${Object.keys(parsed).join(", ")}`);
      
      // Handle both { questions: [...] } and direct array responses
      questions = Array.isArray(parsed) ? parsed : parsed.questions || parsed.requirements || [];
      console.log(`[upload-questions] Extracted ${questions.length} questions from response`);
      
      // Ensure each question has the required fields
      questions = questions.map((q: Question, index) => ({
        id: q.id || `Q${index + 1}`,
        rawText: q.rawText || q.raw_text || "",
        normalizedRequirement: q.normalizedRequirement || q.normalized_requirement || "",
      }));
      
      console.log(`[upload-questions] Processed questions:`, questions.map(q => ({ id: q.id, hasRawText: !!q.rawText, hasNormalized: !!q.normalizedRequirement })));
    } catch (parseError) {
      console.error("[upload-questions] Failed to parse LLM JSON response:", parseError);
      console.error("[upload-questions] Response content that failed to parse:", responseContent);
      return NextResponse.json(
        { error: "Failed to parse LLM response", details: String(parseError) },
        { status: 500 }
      );
    }

    const totalDuration = Date.now() - startTime;
    console.log(`[upload-questions] Successfully processed ${questions.length} questions in ${totalDuration}ms`);
    return NextResponse.json({ questions });
  } catch (error) {
    const totalDuration = Date.now() - startTime;
    console.error(`[upload-questions] Error after ${totalDuration}ms:`, error);
    if (error instanceof Error) {
      console.error("[upload-questions] Error name:", error.name);
      console.error("[upload-questions] Error message:", error.message);
      console.error("[upload-questions] Error stack:", error.stack);
    }
    return NextResponse.json(
      { error: "Internal server error", details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}

