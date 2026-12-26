"use client";

import type { ImageJob, ImageJobResult } from "@/lib/web-api/contracts";
import type { ReactNode } from "react";
import { MasonryGrid } from "@/components/ui/MasonryGrid/MasonryGrid";

import { FileCard, type FileResultState } from "../FileCard/FileCard";
import { useArtifactDeletion } from "../artifact-deletion";

type FilesGridProps = {
  children?: ReactNode;
  jobs: ImageJob[];
  onOpenPreview: (
    job: ImageJob,
    artifact: ImageJobResult["artifacts"][number],
    trigger: HTMLButtonElement,
  ) => void;
  onRetryJob: (job: ImageJob) => void;
  onRequestResult: (job: ImageJob) => void;
  retryingJobIDs: ReadonlySet<string>;
  resultsByJobID: Record<string, ImageJobResult>;
  resultStatesByJobID: Record<string, FileResultState>;
  packColumns?: boolean;
};

export function FilesGrid({ children, jobs, onOpenPreview, onRequestResult, onRetryJob, packColumns, resultsByJobID, resultStatesByJobID, retryingJobIDs }: Readonly<FilesGridProps>) {
  const deletion = useArtifactDeletion();
  const visibleJobs = jobs.filter(job => !resultsByJobID[job.id] || resultsByJobID[job.id].artifacts.some(artifact => !deletion.isDeleted(artifact.id, artifact.deleted)));
  return (
    <MasonryGrid packColumns={packColumns}>
      {visibleJobs.map((job) => (
        <li key={job.id}>
          <FileCard
            isRetrying={retryingJobIDs.has(job.id)}
            job={job}
            onOpenPreview={onOpenPreview}
            onRequestResult={onRequestResult}
            onRetryJob={onRetryJob}
            result={resultsByJobID[job.id] ?? null}
            resultState={resultStatesByJobID[job.id] ?? "idle"}
          />
        </li>
      ))}
      {children}
    </MasonryGrid>
  );
}
