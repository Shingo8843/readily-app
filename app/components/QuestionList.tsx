"use client";

interface Question {
  id: string;
  rawText: string;
  normalizedRequirement: string;
}

interface QuestionListProps {
  questions: Question[];
  onRunCheck: () => void;
  isChecking: boolean;
}

export default function QuestionList({
  questions,
  onRunCheck,
  isChecking,
}: QuestionListProps) {
  if (questions.length === 0) {
    return null;
  }

  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-end mb-4">
        <button
          onClick={onRunCheck}
          disabled={isChecking}
          className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
        >
          {isChecking ? "Checking..." : "Run Check"}
        </button>
      </div>
      <div className="space-y-3">
        {questions.map((question) => (
          <div
            key={question.id}
            className="p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg"
          >
            <div className="flex items-start gap-3">
              <span className="font-semibold text-blue-600 dark:text-blue-400 min-w-[3rem]">
                {question.id}
              </span>
              <div className="flex-1">
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                  {question.rawText}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

