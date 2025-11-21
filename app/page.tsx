"use client";

import { useState } from "react";
import PDFUpload from "./components/PDFUpload";
import QuestionList from "./components/QuestionList";
import ResultsTable from "./components/ResultsTable";

interface Question {
  id: string;
  rawText: string;
  normalizedRequirement: string;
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

type Tab = "questions" | "results";

export default function Home() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>("questions");

  const handleUploadSuccess = (uploadedQuestions: Question[]) => {
    setQuestions(uploadedQuestions);
    setResults([]);
    setError(null);
    setActiveTab("questions"); // Reset to questions tab when new questions are uploaded
  };

  const handleUploadError = (errorMessage: string) => {
    setError(errorMessage);
    setQuestions([]);
    setResults([]);
  };

  const handleRunCheck = async () => {
    if (questions.length === 0) return;

    setIsChecking(true);
    setError(null);
    setResults([]); // Clear previous results

    try {
      // Process questions in chunks to avoid Vercel 60s timeout
      // Each chunk processes 10 questions (should take ~40s, well under 60s limit)
      const CHUNK_SIZE = 10;
      const allResults: CheckResult[] = [];
      const totalChunks = Math.ceil(questions.length / CHUNK_SIZE);

      console.log(`Processing ${questions.length} questions in ${totalChunks} chunks of ${CHUNK_SIZE}`);

      for (let i = 0; i < questions.length; i += CHUNK_SIZE) {
        const chunk = questions.slice(i, i + CHUNK_SIZE);
        const chunkNumber = Math.floor(i / CHUNK_SIZE) + 1;
        
        console.log(`Processing chunk ${chunkNumber}/${totalChunks} (${chunk.length} questions)`);

        const response = await fetch("/api/check-requirements", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ questions: chunk }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || `Failed to check requirements (chunk ${chunkNumber})`);
        }

        const data = await response.json();
        allResults.push(...data.results);
        
        // Update results incrementally for better UX
        setResults([...allResults]);
        console.log(`Chunk ${chunkNumber} completed. Total results: ${allResults.length}`);
      }

      console.log(`All chunks completed. Total results: ${allResults.length}`);
      setResults(allResults);
      // Automatically switch to results tab after check completes
      setActiveTab("results");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to check requirements");
      // Keep partial results if any chunks succeeded
      if (results.length > 0) {
        console.warn("Some chunks failed, but partial results are available");
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            Compliance Checker
          </h1>
          <p className="text-lg text-gray-600 dark:text-gray-400">
            Upload an audit questionnaire PDF to extract and check compliance requirements
          </p>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
            <p className="text-red-800 dark:text-red-200">{error}</p>
          </div>
        )}

        <div className="space-y-8">
          <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-4">
              Upload Questionnaire PDF
            </h2>
            <PDFUpload
              onUploadSuccess={handleUploadSuccess}
              onError={handleUploadError}
            />
          </div>

          {questions.length > 0 && (
            <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow">
              {/* Tabs */}
              <div className="mb-6 border-b border-gray-200 dark:border-gray-700">
                <nav className="flex space-x-8" aria-label="Tabs">
                  <button
                    onClick={() => setActiveTab("questions")}
                    className={`py-4 px-1 border-b-2 font-medium text-sm ${
                      activeTab === "questions"
                        ? "border-blue-500 text-blue-600 dark:text-blue-400"
                        : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-300"
                    }`}
                  >
                    Questions ({questions.length})
                  </button>
                  <button
                    onClick={() => setActiveTab("results")}
                    disabled={results.length === 0}
                    className={`py-4 px-1 border-b-2 font-medium text-sm ${
                      activeTab === "results"
                        ? "border-blue-500 text-blue-600 dark:text-blue-400"
                        : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-300"
                    } ${
                      results.length === 0
                        ? "opacity-50 cursor-not-allowed"
                        : ""
                    }`}
                  >
                    Results ({results.length})
                  </button>
                </nav>
              </div>

              {/* Tab Content */}
              {activeTab === "questions" && (
                <QuestionList
                  questions={questions}
                  onRunCheck={handleRunCheck}
                  isChecking={isChecking}
                />
              )}

              {activeTab === "results" && results.length > 0 && (
                <ResultsTable questions={questions} results={results} />
              )}

              {activeTab === "results" && results.length === 0 && (
                <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                  <p>No results yet. Run the check to see compliance results.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
