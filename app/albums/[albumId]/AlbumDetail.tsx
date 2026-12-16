"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { clearGalleryCache, getGalleryData } from "@/lib/gallery-client";
import type { GalleryAlbum, GalleryPhoto } from "@/lib/gallery-types";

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
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lockError, setLockError] = useState("");
  const [locking, setLocking] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<GalleryPhoto | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    getGalleryData()
      .then((result) => {
        if (!active) return;
        const currentAlbum = result.albums.find((item) => item.id === albumId);
        setAlbum(currentAlbum ?? null);
        setPhotos(result.photos.filter((photo) => photo.albumId === albumId));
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
  }, [albumId]);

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
      if (!current || photos.length === 0) return current;
      const index = photos.findIndex((photo) => photo.id === current.id);
      return photos[(index + direction + photos.length) % photos.length];
    });
  }, [photos]);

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
    () => lightboxPhoto ? photos.findIndex((photo) => photo.id === lightboxPhoto.id) : -1,
    [lightboxPhoto, photos],
  );

  function toggleFavorite(photo: GalleryPhoto) {
    const next = favorites.includes(photo.id)
      ? favorites.filter((id) => id !== photo.id)
      : [...favorites, photo.id];
    setFavorites(next);
    try {
      localStorage.setItem("our-memories-favorites", JSON.stringify(next));
    } catch {
      setError("Your browser could not save this favorite.");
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
        <p className="eyebrow">ALBUM · {loading ? "LOADING" : album?.count ?? 0} PHOTOS</p>
        <h1 id="album-page-title">{album?.title ?? (loading ? "Loading album" : "Album unavailable")}</h1>
        {album?.description && <p className="album-description">{album.description}</p>}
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
        ) : photos.length > 0 ? (
          <div className="masonry album-photo-grid">
            {photos.map((photo) => {
              const favorite = favorites.includes(photo.id);
              return (
                <article className="photo-card" key={photo.id}>
                  <button
                    className="photo-open"
                    type="button"
                    aria-label={`Open photo from ${formatPhotoDate(photo.date)}`}
                    onClick={() => setLightboxPhoto(photo)}
                  >
                    <span className="photo-image">
                      <img
                        src={photo.src}
                        alt={photo.caption || `Photo from ${formatPhotoDate(photo.date)}`}
                        loading="lazy"
                        decoding="async"
                      />
                      <span className="photo-shade" aria-hidden="true" />
                      <span className="photo-caption">
                        <time className="photo-date" dateTime={photo.date}>{formatPhotoDate(photo.date)}</time>
                      </span>
                    </span>
                  </button>
                  <button
                    className={`favorite-card${favorite ? " is-favorite" : ""}`}
                    type="button"
                    aria-label={favorite ? "Remove photo from favorites" : "Add photo to favorites"}
                    aria-pressed={favorite}
                    onClick={() => toggleFavorite(photo)}
                  >
                    <HeartIcon filled={favorite} />
                  </button>
                </article>
              );
            })}
          </div>
        ) : !loading && !error ? (
          <p className="empty-results">There are no photos in this album yet.</p>
        ) : null}
      </section>

      <footer className="site-footer">
        <span>{photos.length} PHOTOS · {album ? "1 ALBUM" : "OUR ALBUMS"}</span>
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
                {String(photoIndex + 1).padStart(2, "0")} / {String(photos.length).padStart(2, "0")}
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
