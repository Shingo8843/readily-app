"use client";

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

interface ResultsTableProps {
  questions: Question[];
  results: CheckResult[];
}

export default function ResultsTable({ questions, results }: ResultsTableProps) {
  if (results.length === 0) {
    return null;
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "met":
        return "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200";
      case "not_met":
        return "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200";
      case "unclear":
        return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200";
      default:
        return "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200";
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "met":
        return "Met";
      case "not_met":
        return "Not Met";
      case "unclear":
        return "Unclear";
      default:
        return status;
    }
  };

  // Create a map of questionId to question for quick lookup
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  return (
    <div className="w-full space-y-4">
      <h2 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
        Compliance Check Results
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse bg-white dark:bg-gray-800 rounded-lg shadow">
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-700">
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider border-b">
                Requirement
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider border-b">
                Status
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider border-b">
                Evidence
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider border-b">
                Reasoning (Optional)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {results.map((result) => {
              const question = questionMap.get(result.questionId);
              return (
                <tr
                  key={result.questionId}
                  className="hover:bg-gray-50 dark:hover:bg-gray-700"
                >
                  <td className="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                    {question?.normalizedRequirement || result.questionId}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(
                        result.status
                      )}`}
                    >
                      {getStatusLabel(result.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
                    {result.bestEvidence ? (
                      <div className="space-y-2">
                        <div className="font-semibold text-gray-900 dark:text-gray-100 break-words">
                          {result.bestEvidence.docId}
                        </div>
                        {result.bestEvidence.page > 0 && (
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            Page {result.bestEvidence.page}
                          </div>
                        )}
                        <div className="mt-2 text-sm break-words max-w-2xl border-l-4 border-blue-200 dark:border-blue-800 pl-3 py-1 bg-blue-50 dark:bg-blue-900/20 rounded">
                          &quot;{result.bestEvidence.snippet}&quot;
                        </div>
                      </div>
                    ) : (
                      <span className="text-gray-400 italic">No evidence found</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
                    {result.reasoning ? (
                      <div className="max-w-md break-words">{result.reasoning}</div>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

