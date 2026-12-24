import { getGalleryErrorMessage } from "./gallery-types";

type NewGalleryMemory = {
  title: string;
  date: string;
  location: string | null;
  note: string | null;
};

export async function createGalleryAlbum(album: NewGalleryMemory) {
  const response = await fetch("/api/gallery", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "create-album", album }),
  });
  const result: unknown = await response.json();
  if (!response.ok) throw new Error(getGalleryErrorMessage(result));
  if (!isRecord(result) || typeof result.albumId !== "string") {
    throw new Error("The album was created, but the server response was incomplete.");
  }
  return { albumId: result.albumId };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPreparedUpload(value: unknown): value is { path: string; signedUrl: string; contentType: string } {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    typeof value.signedUrl === "string" &&
    typeof value.contentType === "string"
  );
}

export async function uploadGalleryMedia(
  file: File,
  memoryId: string | null,
  newMemory: NewGalleryMemory | null = null,
) {
  const details = {
    fileName: file.name,
    fileType: file.type,
    fileSize: file.size,
    memoryId,
    newMemory,
  };
  const prepareResponse = await fetch("/api/gallery", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "prepare", ...details }),
  });
  const preparedResult: unknown = await prepareResponse.json();
  if (!prepareResponse.ok) throw new Error(getGalleryErrorMessage(preparedResult));
  if (!isPreparedUpload(preparedResult)) throw new Error("The server returned an invalid upload link.");

  const storageResponse = await fetch(preparedResult.signedUrl, {
    method: "PUT",
    headers: { "Content-Type": preparedResult.contentType },
    body: file,
  });
  if (!storageResponse.ok) {
    const detail = (await storageResponse.text()).slice(0, 200);
    throw new Error(detail || "The file could not be uploaded to storage.");
  }

  const completeResponse = await fetch("/api/gallery", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "complete", ...details, path: preparedResult.path }),
  });
  const completeResult: unknown = await completeResponse.json();
  if (!completeResponse.ok) throw new Error(getGalleryErrorMessage(completeResult));
  if (!isRecord(completeResult) || typeof completeResult.memoryId !== "string") {
    throw new Error("The media was added, but the server response was incomplete. Reload the page to see it.");
  }

  return { memoryId: completeResult.memoryId };
}

export async function deleteGalleryMedia(id: string) {
  const response = await fetch("/api/gallery", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  const result: unknown = await response.json();
  if (!response.ok) throw new Error(getGalleryErrorMessage(result));

  const warnings = isRecord(result) && Array.isArray(result.warnings)
    ? result.warnings.filter((warning): warning is string => typeof warning === "string")
    : [];
  return warnings;
}

export async function deleteGalleryAlbum(albumId: string) {
  const response = await fetch("/api/gallery", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ albumId }),
  });
  const result: unknown = await response.json();
  if (!response.ok) throw new Error(getGalleryErrorMessage(result));

  const warnings = isRecord(result) && Array.isArray(result.warnings)
    ? result.warnings.filter((warning): warning is string => typeof warning === "string")
    : [];
  return warnings;
}
