"use client";

import { useState } from "react";

interface PDFUploadProps {
  onUploadSuccess: (questions: Question[]) => void;
  onError: (error: string) => void;
}

interface Question {
  id: string;
  rawText: string;
  normalizedRequirement: string;
}

export default function PDFUpload({ onUploadSuccess, onError }: PDFUploadProps) {
  const [isUploading, setIsUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      onError("Please upload a PDF file");
      return;
    }

    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("/api/upload-questions", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to upload PDF");
      }

      const data = await response.json();
      onUploadSuccess(data.questions);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Failed to upload PDF");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="w-full">
      <label
        htmlFor="pdf-upload"
        className="flex flex-col items-center justify-center w-full h-32 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer bg-gray-50 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-700 dark:hover:bg-gray-600"
      >
        <div className="flex flex-col items-center justify-center pt-5 pb-6">
          <svg
            className="w-8 h-8 mb-4 text-gray-500 dark:text-gray-400"
            aria-hidden="true"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 20 16"
          >
            <path
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M13 13h3a3 3 0 0 0 0-6h-.025A5.56 5.56 0 0 0 16 6.5 5.5 5.5 0 0 0 5.207 5.021c-.135.187-.218.395-.264.608A3.5 3.5 0 0 0 2 11.5c0 .527.09 1.035.256 1.5m9.244-9.244a2.5 2.5 0 0 1 3.536 3.536M6.5 15a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"
            />
          </svg>
          <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">
            <span className="font-semibold">Click to upload</span> or drag and drop
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">PDF (MAX. 10MB)</p>
        </div>
        <input
          id="pdf-upload"
          type="file"
          className="hidden"
          accept=".pdf"
          onChange={handleFileChange}
          disabled={isUploading}
        />
      </label>
      {isUploading && (
        <div className="mt-4 text-center text-gray-600 dark:text-gray-400">
          Processing PDF...
        </div>
      )}
    </div>
  );
}

