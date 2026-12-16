"use client";

import { getGalleryErrorMessage, isGalleryData } from "./gallery-types";
import type { GalleryData } from "./gallery-types";

const cacheDurationMs = 5 * 60 * 1000;

let cachedGallery: { data: GalleryData; expiresAt: number } | null = null;
let galleryRequest: Promise<GalleryData> | null = null;
let cacheVersion = 0;

export function getGalleryData() {
  if (cachedGallery && cachedGallery.expiresAt > Date.now()) {
    return Promise.resolve(cachedGallery.data);
  }
  if (galleryRequest) return galleryRequest;

  const requestVersion = cacheVersion;
  const request = fetch("/api/gallery", { cache: "no-store" })
    .then(async (response) => {
      const result: unknown = await response.json();
      if (!response.ok) throw new Error(getGalleryErrorMessage(result));
      if (!isGalleryData(result)) throw new Error("The backend returned an unexpected gallery response.");
      if (requestVersion === cacheVersion) {
        cachedGallery = { data: result, expiresAt: Date.now() + cacheDurationMs };
      }
      return result;
    })
    .finally(() => {
      if (galleryRequest === request) galleryRequest = null;
    });

  galleryRequest = request;
  return request;
}

export function clearGalleryCache() {
  cacheVersion += 1;
  cachedGallery = null;
  galleryRequest = null;
}
