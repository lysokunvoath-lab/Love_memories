export type GalleryMediaType = "image" | "video";

export type GalleryMedia = {
  id: string;
  src: string;
  downloadName: string;
  date: string;
  albumId: string;
  albumTitle: string;
  caption: string;
  mediaType: GalleryMediaType;
};

export type GalleryAlbum = {
  id: string;
  title: string;
  description: string;
  coverSrc: string | null;
  coverMediaType: GalleryMediaType | null;
  count: number;
};

export type GalleryData = {
  galleryTitle: string | null;
  media: GalleryMedia[];
  albums: GalleryAlbum[];
  placesCount: number;
};

function isGalleryMedia(value: unknown): value is GalleryMedia {
  if (typeof value !== "object" || value === null) return false;
  return (
    "id" in value && typeof value.id === "string" &&
    "src" in value && typeof value.src === "string" &&
    "downloadName" in value && typeof value.downloadName === "string" &&
    "date" in value && typeof value.date === "string" &&
    "albumId" in value && typeof value.albumId === "string" &&
    "albumTitle" in value && typeof value.albumTitle === "string" &&
    "caption" in value && typeof value.caption === "string" &&
    "mediaType" in value && (value.mediaType === "image" || value.mediaType === "video")
  );
}

function isGalleryAlbum(value: unknown): value is GalleryAlbum {
  if (typeof value !== "object" || value === null) return false;
  return (
    "id" in value && typeof value.id === "string" &&
    "title" in value && typeof value.title === "string" &&
    "description" in value && typeof value.description === "string" &&
    "coverSrc" in value && (typeof value.coverSrc === "string" || value.coverSrc === null) &&
    "coverMediaType" in value &&
    (value.coverMediaType === "image" || value.coverMediaType === "video" || value.coverMediaType === null) &&
    "count" in value && typeof value.count === "number"
  );
}

export function isGalleryData(value: unknown): value is GalleryData {
  if (typeof value !== "object" || value === null) return false;
  return (
    "galleryTitle" in value &&
    (typeof value.galleryTitle === "string" || value.galleryTitle === null) &&
    "media" in value && Array.isArray(value.media) && value.media.every(isGalleryMedia) &&
    "albums" in value && Array.isArray(value.albums) && value.albums.every(isGalleryAlbum) &&
    "placesCount" in value && typeof value.placesCount === "number"
  );
}

export function getGalleryErrorMessage(value: unknown) {
  if (typeof value === "object" && value !== null && "error" in value && typeof value.error === "string") {
    return value.error;
  }
  return "Could not load gallery data from the backend.";
}
