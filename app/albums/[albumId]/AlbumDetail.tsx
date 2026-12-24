"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { clearGalleryCache, getGalleryData } from "@/lib/gallery-client";
import { deleteGalleryAlbum, deleteGalleryMedia, uploadGalleryMedia } from "@/lib/gallery-management";
import type { GalleryAlbum, GalleryMedia } from "@/lib/gallery-types";
import AnniversaryGate from "@/app/components/AnniversaryGate";

function formatPhotoDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

function HeartIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M20.8 8.7c0 5.2-8.8 10.1-8.8 10.1S3.2 13.9 3.2 8.7a4.5 4.5 0 0 1 8.8-1.3 4.5 4.5 0 0 1 8.8 1.3Z"
        fill={filled ? "currentColor" : "none"}
      />
    </svg>
  );
}

export default function AlbumDetail({ albumId }: { albumId: string }) {
  const router = useRouter();
  const [album, setAlbum] = useState<GalleryAlbum | null>(null);
  const [media, setMedia] = useState<GalleryMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState("");
  const [lockError, setLockError] = useState("");
  const [locking, setLocking] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<GalleryMedia | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [addingMedia, setAddingMedia] = useState(false);
  const [deletingMediaId, setDeletingMediaId] = useState<string | null>(null);
  const [deletingAlbum, setDeletingAlbum] = useState(false);
  const [albumDeleteError, setAlbumDeleteError] = useState("");
  const [uploadProgress, setUploadProgress] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const uploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/session", { cache: "no-store" })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (
          !response.ok ||
          typeof result !== "object" ||
          result === null ||
          !("unlocked" in result)
        ) {
          throw new Error("Could not check the gallery session.");
        }
        if (active && result.unlocked === true) setUnlocked(true);
      })
      .catch(() => {
        if (active) setError("Could not restore the gallery session. Enter your anniversary date to continue.");
      })
      .finally(() => {
        if (active) setSessionLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    let active = true;
    getGalleryData()
      .then((result) => {
        if (!active) return;
        const currentAlbum = result.albums.find((item) => item.id === albumId);
        setAlbum(currentAlbum ?? null);
        setMedia(result.media.filter((item) => item.albumId === albumId));
        if (!currentAlbum) setError("This album could not be found.");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Could not load this album.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [albumId, unlocked]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("our-memories-favorites");
      if (!saved) return;
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.every((id) => typeof id === "string")) {
        setFavorites(parsed);
      }
    } catch {
      setError((current) => current || "Saved favorites could not be loaded.");
    }
  }, []);

  const navigatePhoto = useCallback((direction: number) => {
    setLightboxPhoto((current) => {
      const images = media.filter((item) => item.mediaType === "image");
      if (!current || images.length === 0) return current;
      const index = images.findIndex((item) => item.id === current.id);
      return images[(index + direction + images.length) % images.length];
    });
  }, [media]);

  useEffect(() => {
    if (!lightboxPhoto) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxPhoto(null);
      if (event.key === "ArrowLeft") navigatePhoto(-1);
      if (event.key === "ArrowRight") navigatePhoto(1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxPhoto, navigatePhoto]);

  const photoIndex = useMemo(
    () => lightboxPhoto
      ? media.filter((item) => item.mediaType === "image").findIndex((item) => item.id === lightboxPhoto.id)
      : -1,
    [lightboxPhoto, media],
  );

  function toggleFavorite(item: GalleryMedia) {
    const next = favorites.includes(item.id)
      ? favorites.filter((id) => id !== item.id)
      : [...favorites, item.id];
    setFavorites(next);
    try {
      localStorage.setItem("our-memories-favorites", JSON.stringify(next));
    } catch {
      setError("Your browser could not save this favorite.");
    }
  }

  async function addMemories() {
    const files = Array.from(uploadInputRef.current?.files ?? []);
    if (!files.length) return;

    setAddingMedia(true);
    setUploadError("");
    setUploadMessage("");
    let uploadedCount = 0;
    const failures: string[] = [];

    try {
      for (const [index, file] of files.entries()) {
        setUploadProgress(`ADDING ${index + 1} OF ${files.length}...`);
        try {
          await uploadGalleryMedia(file, albumId);
          uploadedCount += 1;
        } catch (uploadFailure) {
          const reason = uploadFailure instanceof Error ? uploadFailure.message : "Upload failed.";
          failures.push(`${file.name}: ${reason}`);
        }
      }

      if (uploadInputRef.current) uploadInputRef.current.value = "";
      if (uploadedCount > 0) {
        clearGalleryCache();
        try {
          const result = await getGalleryData();
          const updatedAlbum = result.albums.find((item) => item.id === albumId);
          if (!updatedAlbum) throw new Error("The album could not be found after upload.");
          setAlbum(updatedAlbum);
          setMedia(result.media.filter((item) => item.albumId === albumId));
        } catch {
          setUploadError(`Added ${uploadedCount} file${uploadedCount === 1 ? "" : "s"}, but the album could not refresh. Reload to see the changes.`);
          return;
        }
      }

      if (failures.length) {
        const addedMessage = uploadedCount ? `Added ${uploadedCount} file${uploadedCount === 1 ? "" : "s"}. ` : "";
        setUploadError(`${addedMessage}${failures.join(" ")}`);
      } else {
        setUploadMessage(`Added ${uploadedCount} file${uploadedCount === 1 ? "" : "s"} to this album.`);
      }
    } finally {
      setAddingMedia(false);
      setUploadProgress("");
    }
  }

  async function deleteMedia(item: GalleryMedia) {
    if (!window.confirm(`Permanently delete "${item.downloadName}" from this album?`)) return;

    setDeletingMediaId(item.id);
    setUploadError("");
    setUploadMessage("");
    try {
      const warnings = await deleteGalleryMedia(item.id);
      setFavorites((current) => current.filter((id) => id !== item.id));
      setLightboxPhoto((current) => current?.id === item.id ? null : current);

      clearGalleryCache();
      try {
        const result = await getGalleryData();
        const updatedAlbum = result.albums.find((entry) => entry.id === albumId);
        if (!updatedAlbum) throw new Error("The album could not be found after deletion.");
        setAlbum(updatedAlbum);
        setMedia(result.media.filter((entry) => entry.albumId === albumId));
        setUploadMessage(
          warnings.length
            ? `Media deleted. ${warnings.join(" ")}`
            : `${item.mediaType === "video" ? "Video" : "Photo"} deleted.`,
        );
      } catch {
        setUploadError("Media was deleted, but the album could not refresh. Reload to see the changes.");
      }
    } catch (deleteError) {
      setUploadError(deleteError instanceof Error ? deleteError.message : "The media could not be deleted.");
    } finally {
      setDeletingMediaId(null);
    }
  }

  async function deleteAlbum() {
    if (!album || !window.confirm(`Permanently delete "${album.title}" and all ${album.count} items? This cannot be undone.`)) return;

    setDeletingAlbum(true);
    setAlbumDeleteError("");
    try {
      const warnings = await deleteGalleryAlbum(album.id);
      const nextFavorites = favorites.filter((id) => !media.some((item) => item.id === id));
      setFavorites(nextFavorites);
      try {
        localStorage.setItem("our-memories-favorites", JSON.stringify(nextFavorites));
      } catch {
        window.alert("The album was deleted, but saved favorites could not be updated.");
      }
      if (warnings.length) window.alert(warnings.join(" "));
      clearGalleryCache();
      router.replace("/#albums");
    } catch (deleteError) {
      setAlbumDeleteError(deleteError instanceof Error ? deleteError.message : "The album could not be deleted.");
      setDeletingAlbum(false);
    }
  }

  async function lockGallery() {
    setLocking(true);
    setLockError("");
    try {
      const response = await fetch("/api/lock", { method: "POST" });
      if (!response.ok) throw new Error("Lock request failed.");
      clearGalleryCache();
      router.replace("/");
    } catch {
      setLockError("Could not lock the gallery. Please try again.");
      setLocking(false);
    }
  }

  if (sessionLoading) {
    return <main className="session-loading" aria-label="Checking gallery access" />;
  }

  if (!unlocked) {
    return (
      <AnniversaryGate
        initialError={error}
        onUnlock={() => {
          setError("");
          setUnlocked(true);
        }}
      />
    );
  }

  return (
    <main className="album-page">
      <header className="album-page-header">
        <Link className="brand" href="/" aria-label="Our Memories home">
          Our <span>Memories</span>
        </Link>
        <div className="album-page-actions">
          <Link className="back-link" href="/#albums">← BACK TO ALBUMS</Link>
          <button className="nav-lock" type="button" onClick={lockGallery} disabled={locking}>
            {locking ? "LOCKING..." : "LOCK"}
          </button>
        </div>
      </header>

      <section className="album-page-content" aria-labelledby="album-page-title">
        <p className="eyebrow">ALBUM · {loading ? "LOADING" : album?.count ?? 0} ITEMS</p>
        <h1 id="album-page-title">{album?.title ?? (loading ? "Loading album" : "Album unavailable")}</h1>
        {album?.description && <p className="album-description">{album.description}</p>}
        {album && (
          <>
            <div className="album-management-actions">
              <button
                className="button button-danger"
                type="button"
                disabled={addingMedia || deletingMediaId !== null || deletingAlbum}
                onClick={() => void deleteAlbum()}
              >
                {deletingAlbum ? "DELETING ALBUM..." : "DELETE ALBUM"}
              </button>
              <button
                className="button"
                type="button"
                aria-expanded={editMode}
                aria-controls="album-media-form"
                disabled={addingMedia || deletingMediaId !== null || deletingAlbum}
                onClick={() => {
                  setEditMode((editing) => !editing);
                  setUploadError("");
                  setUploadMessage("");
                }}
              >
                {editMode ? "DONE" : "EDIT"}
              </button>
            </div>
            {albumDeleteError && <p className="gallery-error" role="alert">{albumDeleteError}</p>}
            {editMode && (
              <div id="album-media-form" className="album-add-media">
                <input
                  ref={uploadInputRef}
                  id="album-media-input"
                  type="file"
                  multiple
                  hidden
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm"
                  onChange={() => void addMemories()}
                />
                <button
                  className="button"
                  type="button"
                  disabled={addingMedia || deletingMediaId !== null || deletingAlbum}
                  onClick={() => uploadInputRef.current?.click()}
                >
                  {addingMedia ? uploadProgress || "ADDING..." : "ADD TO ALBUM"}
                </button>
                {uploadError && <p className="gallery-error" role="alert">{uploadError}</p>}
                {uploadMessage && <p className="management-message" role="status">{uploadMessage}</p>}
              </div>
            )}
          </>
        )}
        <div className="album-page-rule" />
        {error && (
          <div className="album-page-message" role="alert">
            <p>{error}</p>
            {error.includes("Unlock") && <Link className="button" href="/">UNLOCK GALLERY</Link>}
          </div>
        )}
        {lockError && <p className="gallery-error" role="alert">{lockError}</p>}
        {loading ? (
          <p className="empty-results" role="status">Gathering these memories…</p>
        ) : media.length > 0 ? (
          <div className="masonry album-photo-grid">
            {media.map((item) => {
              const favorite = favorites.includes(item.id);
              return (
                <article className="photo-card" key={item.id}>
                  {item.mediaType === "video" ? (
                    <div className="video-media-wrap">
                      <video
                        className="gallery-video"
                        src={item.src}
                        controls
                        playsInline
                        preload="none"
                        aria-label={`Video from ${formatPhotoDate(item.date)}`}
                      >
                        Your browser does not support video playback.
                      </video>
                      <div className="video-card-caption">
                        <time className="photo-date" dateTime={item.date}>{formatPhotoDate(item.date)}</time>
                        {item.caption && <span>{item.caption}</span>}
                      </div>
                    </div>
                  ) : (
                    <button
                      className="photo-open"
                      type="button"
                      aria-label={`Open photo from ${formatPhotoDate(item.date)}`}
                      onClick={() => setLightboxPhoto(item)}
                    >
                      <span className="photo-image">
                        <img
                          src={item.src}
                          alt={item.caption || `Photo from ${formatPhotoDate(item.date)}`}
                          loading="lazy"
                          decoding="async"
                        />
                        <span className="photo-shade" aria-hidden="true" />
                        <span className="photo-caption">
                          <time className="photo-date" dateTime={item.date}>{formatPhotoDate(item.date)}</time>
                        </span>
                      </span>
                    </button>
                  )}
                  {editMode && (
                    <button
                      className="media-delete"
                      type="button"
                      disabled={deletingMediaId !== null || addingMedia || deletingAlbum}
                      onClick={() => void deleteMedia(item)}
                      aria-label={`Delete ${item.mediaType} ${item.downloadName}`}
                    >
                      {deletingMediaId === item.id ? "DELETING..." : "DELETE"}
                    </button>
                  )}
                  <button
                    className={`favorite-card${favorite ? " is-favorite" : ""}`}
                    type="button"
                    aria-label={favorite ? "Remove media from favorites" : "Add media to favorites"}
                    aria-pressed={favorite}
                    onClick={() => toggleFavorite(item)}
                  >
                    <HeartIcon filled={favorite} />
                  </button>
                </article>
              );
            })}
          </div>
        ) : !loading && !error ? (
          <p className="empty-results">There are no photos or videos in this album yet.</p>
        ) : null}
      </section>

      <footer className="site-footer">
        <span>{media.length} ITEMS · {album ? "1 ALBUM" : "OUR ALBUMS"}</span>
        <span>MADE WITH LOVE</span>
      </footer>

      <AnimatePresence>
        {lightboxPhoto && (
          <motion.div
            className="lightbox"
            role="dialog"
            aria-modal="true"
            aria-label="Photo viewer"
            tabIndex={-1}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="lightbox-top">
              <span className="lightbox-count">
                {String(photoIndex + 1).padStart(2, "0")} / {String(media.filter((item) => item.mediaType === "image").length).padStart(2, "0")}
              </span>
              <div className="lightbox-tools">
                <button
                  className={`lightbox-action${favorites.includes(lightboxPhoto.id) ? " is-favorite" : ""}`}
                  type="button"
                  aria-label={favorites.includes(lightboxPhoto.id) ? "Remove photo from favorites" : "Add photo to favorites"}
                  aria-pressed={favorites.includes(lightboxPhoto.id)}
                  onClick={() => toggleFavorite(lightboxPhoto)}
                >
                  <HeartIcon filled={favorites.includes(lightboxPhoto.id)} />
                </button>
                <a className="lightbox-action" href={lightboxPhoto.src} download={lightboxPhoto.downloadName} aria-label="Download photo">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" /></svg>
                </a>
                <button className="lightbox-action" type="button" aria-label="Close photo viewer" onClick={() => setLightboxPhoto(null)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </button>
              </div>
            </div>
            <div className="lightbox-stage">
              <button className="lightbox-arrow" type="button" aria-label="Previous photo" onClick={() => navigatePhoto(-1)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
              </button>
              <div className="lightbox-image">
                <img
                  src={lightboxPhoto.src}
                  alt={lightboxPhoto.caption || `Photo from ${formatPhotoDate(lightboxPhoto.date)}`}
                  loading="eager"
                  decoding="async"
                />
              </div>
              <button className="lightbox-arrow" type="button" aria-label="Next photo" onClick={() => navigatePhoto(1)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
              </button>
            </div>
            <div className="lightbox-caption">
              <time dateTime={lightboxPhoto.date}>{formatPhotoDate(lightboxPhoto.date)}</time>
              {lightboxPhoto.caption && <p>{lightboxPhoto.caption}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
