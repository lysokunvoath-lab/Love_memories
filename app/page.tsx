"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, PointerEvent, ReactNode } from "react";
import { siteConfig } from "@/data/config";
import { clearGalleryCache, getGalleryData } from "@/lib/gallery-client";
import { createGalleryAlbum } from "@/lib/gallery-management";
import { getGalleryErrorMessage } from "@/lib/gallery-types";
import type { GalleryAlbum, GalleryData, GalleryMedia } from "@/lib/gallery-types";
import AnniversaryGate from "./components/AnniversaryGate";

type SectionId = "home" | "gallery" | "albums";

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function formatPhotoDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

function formatRelationshipDate(date: string) {
  return new Date(`${date}T12:00:00`)
    .toLocaleDateString("en-US", { month: "long", year: "numeric" })
    .toUpperCase();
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

function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.15 });
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      ref={ref}
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 22 }}
      animate={reduceMotion || inView ? { opacity: 1, y: 0 } : undefined}
      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.8 });
  const reduceMotion = useReducedMotion();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!inView) return;
    if (reduceMotion) {
      setCount(value);
      return;
    }
    const start = performance.now();
    const duration = 900;
    let frame = 0;
    const animateCount = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      setCount(Math.floor(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(animateCount);
    };
    frame = requestAnimationFrame(animateCount);
    return () => cancelAnimationFrame(frame);
  }, [inView, reduceMotion, value]);

  return <span ref={ref}>{count.toLocaleString("en-US")}</span>;
}

function getDaysTogether(startDate: string) {
  const [year, month, day] = startDate.split("-").map(Number);
  const start = new Date(year, month - 1, day);
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(0, Math.floor((todayStart.getTime() - start.getTime()) / 86_400_000));
}

export default function HomePage() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const createAlbumDialogRef = useRef<HTMLDialogElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [galleryData, setGalleryData] = useState<GalleryData | null>(null);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryError, setGalleryError] = useState("");
  const [lockError, setLockError] = useState("");
  const [locking, setLocking] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionId>("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaError, setMediaError] = useState("");
  const [daysTogether, setDaysTogether] = useState(0);
  const [yearFilter, setYearFilter] = useState("All");
  const [visibleCount, setVisibleCount] = useState(8);
  const [lightboxPhoto, setLightboxPhoto] = useState<GalleryMedia | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [storageError, setStorageError] = useState("");
  const [relationshipStartDate, setRelationshipStartDate] = useState("");
  const [createAlbumOpen, setCreateAlbumOpen] = useState(false);
  const [albumTitle, setAlbumTitle] = useState("");
  const [albumDate, setAlbumDate] = useState("");
  const [albumLocation, setAlbumLocation] = useState("");
  const [albumNote, setAlbumNote] = useState("");
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [albumFormError, setAlbumFormError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/session", { cache: "no-store" })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok || typeof result !== "object" || result === null || !("unlocked" in result)) {
          throw new Error("Could not check the gallery session.");
        }
        if (
          result.unlocked === true &&
          "anniversaryDate" in result &&
          typeof result.anniversaryDate === "string"
        ) {
          if (active) {
            setRelationshipStartDate(result.anniversaryDate);
            setDaysTogether(getDaysTogether(result.anniversaryDate));
            setUnlocked(true);
          }
        }
      })
      .catch(() => {
        if (active) setGalleryError("Could not restore the gallery session. Enter your anniversary date to continue.");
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
    setGalleryLoading(true);
    setGalleryError("");

    getGalleryData()
      .then((result) => {
        if (active) setGalleryData(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setGalleryError(error instanceof Error ? error.message : "Could not load gallery data from the backend.");
        }
      })
      .finally(() => {
        if (active) setGalleryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    const video = videoRef.current;
    if (!video) return;
    const syncDuration = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) setDuration(video.duration);
    };
    syncDuration();
    video.addEventListener("loadedmetadata", syncDuration);
    video.addEventListener("durationchange", syncDuration);
    return () => {
      video.removeEventListener("loadedmetadata", syncDuration);
      video.removeEventListener("durationchange", syncDuration);
    };
  }, [unlocked]);

  useEffect(() => {
    const dialog = createAlbumDialogRef.current;
    if (!dialog) return;
    if (createAlbumOpen && !dialog.open) dialog.showModal();
    if (!createAlbumOpen && dialog.open) dialog.close();
  }, [createAlbumOpen]);

  useEffect(() => {
    if (!unlocked) return;
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const sections = (["home", "gallery", "albums"] as SectionId[])
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => section !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActiveSection(visible.target.id as SectionId);
      },
      { rootMargin: "-25% 0px -60% 0px", threshold: [0, 0.2, 0.5] },
    );
    sections.forEach((section) => observer.observe(section));

    return () => {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, [unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    try {
      const storedFavorites = localStorage.getItem("our-memories-favorites");
      if (storedFavorites) {
        const parsed: unknown = JSON.parse(storedFavorites);
        if (Array.isArray(parsed) && parsed.every((id) => typeof id === "string")) {
          setFavorites(parsed);
        } else {
          throw new Error("Saved favorites have an invalid format.");
        }
      }
    } catch {
      setStorageError("Favorites could not be loaded from this browser.");
    }
  }, [unlocked]);

  useEffect(() => {
    if (!lightboxPhoto) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    lightboxRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [Boolean(lightboxPhoto)]);

  const galleryMedia = galleryData?.media ?? [];
  const albums: GalleryAlbum[] = galleryData?.albums ?? [];
  const years = useMemo(
    () => [
      "All",
      ...Array.from(new Set(galleryMedia.map((media) => media.date.slice(0, 4)))).sort((a, b) =>
        b.localeCompare(a),
      ),
    ],
    [galleryMedia],
  );
  const filteredMedia = useMemo(
    () => galleryMedia.filter((media) => {
      const matchesYear = yearFilter === "All" || media.date.startsWith(yearFilter);
      return matchesYear;
    }),
    [galleryMedia, yearFilter],
  );
  const visibleMedia = filteredMedia.slice(0, visibleCount);
  const filteredImages = filteredMedia.filter((media) => media.mediaType === "image");
  const lightboxIndex = lightboxPhoto
    ? filteredImages.findIndex((media) => media.id === lightboxPhoto.id)
    : -1;
  const closeMenu = () => setMenuOpen(false);

  const navigateLightbox = useCallback((direction: number) => {
    setLightboxPhoto((current) => {
      if (!current) return current;
      const images = filteredMedia.filter((media) => media.mediaType === "image");
      const index = images.findIndex((media) => media.id === current.id);
      if (index < 0 || images.length === 0) return current;
      return images[(index + direction + images.length) % images.length];
    });
  }, [filteredMedia]);

  useEffect(() => {
    if (!lightboxPhoto) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxPhoto(null);
      if (event.key === "ArrowLeft") navigateLightbox(-1);
      if (event.key === "ArrowRight") navigateLightbox(1);
      if (event.key === "Tab") {
        const dialog = lightboxRef.current;
        const focusable = dialog?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]");
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxPhoto, navigateLightbox]);

  function toggleFavorite(media: GalleryMedia) {
    const next = favorites.includes(media.id)
      ? favorites.filter((id) => id !== media.id)
      : [...favorites, media.id];
    setFavorites(next);
    try {
      localStorage.setItem("our-memories-favorites", JSON.stringify(next));
      setStorageError("");
    } catch {
      setStorageError("Your browser could not save this favorite.");
    }
  }

  async function createAlbum(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatingAlbum(true);
    setAlbumFormError("");
    try {
      const { albumId: createdAlbumId } = await createGalleryAlbum({
        title: albumTitle.trim(),
        date: albumDate,
        location: albumLocation.trim() || null,
        note: albumNote.trim() || null,
      });
      clearGalleryCache();
      setCreateAlbumOpen(false);
      router.push(`/albums/${encodeURIComponent(createdAlbumId)}`);
    } catch (error) {
      setAlbumFormError(error instanceof Error ? error.message : "The album could not be created.");
    } finally {
      setCreatingAlbum(false);
    }
  }

  async function playFilm() {
    const video = videoRef.current;
    if (!video) return;
    video.loop = false;
    video.muted = false;
    setIsMuted(false);
    setMediaError("");
    try {
      const fullscreen = video.requestFullscreen?.();
      await Promise.all([video.play(), fullscreen]);
      setIsPlaying(true);
    } catch {
      setMediaError("The film could not start. Check that the video file is available.");
    }
  }

  async function toggleFullscreen() {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await video.requestFullscreen();
      }
    } catch {
      setMediaError("Fullscreen is not available in this browser.");
    }
  }

  function handleSwipeStart(event: PointerEvent<HTMLDivElement>) {
    swipeStart.current = { x: event.clientX, y: event.clientY };
  }

  function handleSwipeEnd(event: PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) > 55 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25) {
      navigateLightbox(deltaX < 0 ? 1 : -1);
    }
  }

  async function lockGallery() {
    setLocking(true);
    setLockError("");
    try {
      const response = await fetch("/api/lock", { method: "POST" });
      if (!response.ok) throw new Error("The lock request failed.");
    } catch {
      setLockError("Could not lock the gallery. Please try again.");
      setLocking(false);
      return;
    }

    setLightboxPhoto(null);
    setMenuOpen(false);
    setGalleryData(null);
    setGalleryLoading(false);
    setGalleryError("");
    clearGalleryCache();
    setDaysTogether(0);
    setRelationshipStartDate("");
    setYearFilter("All");
    setVisibleCount(8);
    setCreateAlbumOpen(false);
    setAlbumFormError("");
    setUnlocked(false);
    setLocking(false);
  }

  if (sessionLoading) {
    return <main className="session-loading" aria-label="Checking gallery access" />;
  }

  if (!unlocked) {
    return (
      <AnniversaryGate
        initialError={galleryError}
        onUnlock={(anniversaryDate) => {
          setRelationshipStartDate(anniversaryDate);
          setDaysTogether(getDaysTogether(anniversaryDate));
          setUnlocked(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0b0b] text-[#f5f1ee]">
      <header className={`site-header${scrolled ? " scrolled" : ""}${menuOpen ? " menu-open" : ""}`}>
        <a className="brand" href="#home" onClick={closeMenu} aria-label="Our Memories home">
          Our <span>Memories</span>
        </a>
        <button
          className="menu-toggle"
          type="button"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {menuOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
        <nav className="desktop-nav" aria-label="Main navigation">
          {([
              ["home", "HOME"],
              ["gallery", "GALLERY"],
              ["albums", "ALBUMS"],
            ] as [SectionId, string][]).map(([id, label]) => (
            <a
              key={id}
              className={`nav-link${activeSection === id ? " active" : ""}`}
              href={`#${id}`}
              onClick={closeMenu}
            >
              {label}
            </a>
          ))}
          <button className="nav-lock" type="button" onClick={lockGallery} aria-label="Lock gallery" disabled={locking}>
            {locking ? "LOCKING..." : "LOCK"}
          </button>
        </nav>
      </header>

      <main>
        <section className="hero" id="home" aria-label="Our story">
          <video
            ref={videoRef}
            className="hero-video"
            src={siteConfig.heroVideo}
            poster={galleryMedia.find((media) => media.mediaType === "image")?.src}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-label="A short film of our memories"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
            onLoadedMetadata={(event) => {
              const videoDuration = event.currentTarget.duration;
              if (Number.isFinite(videoDuration) && videoDuration > 0) setDuration(videoDuration);
            }}
            onError={() => setMediaError("The hero video could not be loaded. Replace public/hero.mp4 to add your film.")}
          />
          <div className="hero-overlay" aria-hidden="true" />
          <motion.div
            className="hero-content"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: "easeOut", delay: 0.15 }}
          >
            <p className="hero-label">
              {siteConfig.heroLabel} {formatRelationshipDate(relationshipStartDate)}
            </p>
            <h1>
              {siteConfig.heroHeadline}
              <br />
              <em>{siteConfig.heroHighlight}</em>
            </h1>
            <div className="hero-actions">
              <a className="button" href="#gallery">
                ENTER GALLERY
              </a>
              <button className="button button-outline" type="button" onClick={playFilm}>
                <span aria-hidden="true">▶</span> PLAY FILM
              </button>
            </div>
          </motion.div>
          <div className="hero-controls" aria-label="Video controls">
            <button
              className="control-icon"
              type="button"
              aria-label={isPlaying ? "Pause background film" : "Play background film"}
              onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                if (video.paused) void video.play();
                else video.pause();
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {isPlaying ? <path d="M8 5v14M16 5v14" /> : <path d="m8 5 11 7-11 7z" />}
              </svg>
            </button>
            <input
              className="video-progress"
              type="range"
              min="0"
              max={duration || 1}
              step="0.1"
              value={Math.min(currentTime, duration || 1)}
              aria-label="Seek through background film"
              onChange={(event) => {
                const time = Number(event.currentTarget.value);
                if (videoRef.current) videoRef.current.currentTime = time;
                setCurrentTime(time);
              }}
            />
            <span className="video-time" aria-live="off">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
            <button
              className="control-icon"
              type="button"
              aria-label={isMuted ? "Unmute background film" : "Mute background film"}
              onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                video.muted = !video.muted;
                setIsMuted(video.muted);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {isMuted ? (
                  <path d="M4 9v6h4l5 4V5L8 9H4Zm12-1 5 8m0-8-5 8" />
                ) : (
                  <path d="M4 9v6h4l5 4V5L8 9H4Zm12-.5a5 5 0 0 1 0 7m2.5-9.5a8.5 8.5 0 0 1 0 12" />
                )}
              </svg>
            </button>
            <button className="control-icon" type="button" aria-label="View film fullscreen" onClick={toggleFullscreen}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4" />
              </svg>
            </button>
          </div>
          {mediaError && <p className="video-error" role="status">{mediaError}</p>}
        </section>

        <Reveal className="section-wrap">
          <section className="stats" aria-label="Our memories in numbers">
            <div className="stat">
              <span className="stat-number"><CountUp value={daysTogether} /></span>
              <span className="stat-label">Days together</span>
            </div>
            <div className="stat">
              <span className="stat-number"><CountUp value={galleryMedia.length} /></span>
              <span className="stat-label">Memories</span>
            </div>
            <div className="stat">
              <span className="stat-number"><CountUp value={galleryData?.placesCount ?? 0} /></span>
              <span className="stat-label">Places</span>
            </div>
            <div className="stat">
              <span className="stat-number"><CountUp value={albums.length} /></span>
              <span className="stat-label">Albums</span>
            </div>
          </section>
        </Reveal>

        <Reveal className="section-wrap">
          <section className="albums-section" id="albums" aria-labelledby="albums-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">ALBUMS</p>
                <h2 id="albums-title">Little chapters</h2>
              </div>
              <div className="albums-heading-actions">
                <button
                  className="button manage-toggle"
                  type="button"
                  aria-haspopup="dialog"
                  aria-controls="album-create-form"
                  onClick={() => {
                    setCreateAlbumOpen(true);
                    setAlbumFormError("");
                  }}
                >
                  CREATE ALBUM
                </button>
                <a className="text-link" href="#gallery">VIEW ALL</a>
              </div>
            </div>
            <dialog
              ref={createAlbumDialogRef}
              id="album-create-form"
              className="album-create-dialog"
              aria-labelledby="album-create-title"
              onClose={() => setCreateAlbumOpen(false)}
            >
              <form className="media-upload-form" onSubmit={createAlbum}>
                <p id="album-create-title" className="eyebrow">NEW ALBUM</p>
                <div className="media-upload-fields">
                  <label>
                    Album title
                    <input
                      required
                      maxLength={120}
                      value={albumTitle}
                      onChange={(event) => setAlbumTitle(event.target.value)}
                      placeholder="A little memory"
                    />
                  </label>
                  <label>
                    Date
                    <input
                      required
                      type="date"
                      value={albumDate}
                      onChange={(event) => setAlbumDate(event.target.value)}
                    />
                  </label>
                  <label>
                    Place <span>(optional)</span>
                    <input
                      maxLength={120}
                      value={albumLocation}
                      onChange={(event) => setAlbumLocation(event.target.value)}
                      placeholder="Where it happened"
                    />
                  </label>
                  <label>
                    Description <span>(optional)</span>
                    <input
                      maxLength={1000}
                      value={albumNote}
                      onChange={(event) => setAlbumNote(event.target.value)}
                      placeholder="Describe this album"
                    />
                  </label>
                </div>
                {albumFormError && <p className="gallery-error" role="alert">{albumFormError}</p>}
                <div className="media-upload-actions">
                  <button className="button" type="button" onClick={() => setCreateAlbumOpen(false)}>
                    CANCEL
                  </button>
                  <button className="button" type="submit" disabled={creatingAlbum}>
                    {creatingAlbum ? "CREATING..." : "CREATE ALBUM"}
                  </button>
                </div>
              </form>
            </dialog>
            {galleryLoading ? (
              <p className="empty-results" role="status">Loading albums…</p>
            ) : albums.length ? (
              <div className="album-grid">
                {albums.map((album) => (
                  <Link
                    className="album-tile"
                    key={album.id}
                    href={`/albums/${encodeURIComponent(album.id)}`}
                    aria-label={`Show ${album.title} album, ${album.count} items`}
                  >
                    {album.coverSrc && album.coverMediaType === "video" ? (
                      <video src={album.coverSrc} muted loop autoPlay playsInline preload="metadata" aria-hidden="true" />
                    ) : album.coverSrc ? (
                      <img src={album.coverSrc} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <span className="album-tile-placeholder" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM8 9h.01M20 15l-5-5-7 7" /></svg>
                        <span>NEW ALBUM</span>
                      </span>
                    )}
                    <span className="album-info">
                      <span className="album-info-copy">
                        <strong>{album.title}</strong>
                        {album.description && <span className="album-info-description">{album.description}</span>}
                      </span>
                      <span>{album.count} {album.count === 1 ? "item" : "items"}</span>
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="empty-results">
                {galleryError ? "Albums could not be loaded." : "No memories have been added yet."}
              </p>
            )}
          </section>
        </Reveal>

        <Reveal className="section-wrap">
          <section className="gallery-section" id="gallery" aria-labelledby="gallery-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">THE GOOD DAYS</p>
                <h2 id="gallery-title">{galleryData?.galleryTitle ?? "Our gallery"}</h2>
              </div>
            </div>
            <div className="filter-row" role="group" aria-label="Filter memories by year">
              {years.map((year) => (
                <button
                  className={`filter-button${yearFilter === year ? " active" : ""}`}
                  key={year}
                  type="button"
                  aria-pressed={yearFilter === year}
                  onClick={() => {
                    setYearFilter(year);
                    setVisibleCount(8);
                  }}
                >
                  {year}
                </button>
              ))}
            </div>
            {galleryError && <p className="gallery-error" role="alert">{galleryError}</p>}
            {galleryLoading ? (
              <p className="empty-results" role="status">Loading memories…</p>
            ) : visibleMedia.length > 0 ? (
              <div className="masonry">
                {visibleMedia.map((media) => {
                  const favorite = favorites.includes(media.id);
                  return (
                    <article className="photo-card" key={media.id}>
                      {media.mediaType === "video" ? (
                        <div className="video-media-wrap">
                          <video
                            className="gallery-video"
                            src={media.src}
                            controls
                            playsInline
                            preload="none"
                            aria-label={`Video from ${formatPhotoDate(media.date)}`}
                          >
                            Your browser does not support video playback.
                          </video>
                          <div className="video-card-caption">
                            <time className="photo-date" dateTime={media.date}>{formatPhotoDate(media.date)}</time>
                            {media.caption && <span>{media.caption}</span>}
                          </div>
                        </div>
                      ) : (
                        <button
                          className="photo-open"
                          type="button"
                          onClick={() => setLightboxPhoto(media)}
                          aria-label={`Open photo from ${formatPhotoDate(media.date)}`}
                        >
                          <span className="photo-image">
                            <img
                              src={media.src}
                              alt={media.caption || `Photo from ${formatPhotoDate(media.date)}`}
                              loading="lazy"
                              decoding="async"
                            />
                            <span className="photo-shade" aria-hidden="true" />
                            <span className="photo-caption">
                              <time className="photo-date" dateTime={media.date}>{formatPhotoDate(media.date)}</time>
                            </span>
                          </span>
                        </button>
                      )}
                      <button
                        className={`favorite-card${favorite ? " is-favorite" : ""}`}
                        type="button"
                        aria-label={favorite ? "Remove media from favorites" : "Add media to favorites"}
                        aria-pressed={favorite}
                        onClick={() => toggleFavorite(media)}
                      >
                        <HeartIcon filled={favorite} />
                      </button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="empty-results">
                {galleryError ? "Gallery media could not be loaded." : "No photos or videos have been added yet."}
              </p>
            )}
            {visibleCount < filteredMedia.length && (
              <div className="load-more-wrap">
                <button className="button load-more" type="button" onClick={() => setVisibleCount((count) => count + 4)}>
                  LOAD MORE
                </button>
              </div>
            )}
          </section>
        </Reveal>

      </main>

      {(storageError || lockError) && (
        <p className="storage-message" role={lockError ? "alert" : "status"}>{lockError || storageError}</p>
      )}

      <footer className="site-footer">
        <span>{galleryMedia.length} ITEMS · {albums.length} ALBUMS</span>
        <span>MADE WITH LOVE</span>
      </footer>

      <AnimatePresence>
        {lightboxPhoto && (
          <motion.div
            ref={lightboxRef}
            className="lightbox"
            role="dialog"
            aria-modal="true"
            aria-label="Photo viewer"
            tabIndex={-1}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(event) => {
              if (event.target === event.currentTarget) setLightboxPhoto(null);
            }}
          >
            <div className="lightbox-top">
              <span className="lightbox-count">
                {String(Math.max(lightboxIndex + 1, 1)).padStart(2, "0")} / {String(filteredImages.length).padStart(2, "0")}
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
                <a
                  className="lightbox-action"
                  href={lightboxPhoto.src}
                  download={lightboxPhoto.downloadName}
                  aria-label="Download photo"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" />
                  </svg>
                </a>
                <button
                  className="lightbox-action"
                  type="button"
                  aria-label="Close photo viewer"
                  onClick={() => setLightboxPhoto(null)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m6 6 12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
            </div>
            <div
              className="lightbox-stage"
              onPointerDown={handleSwipeStart}
              onPointerUp={handleSwipeEnd}
              onPointerCancel={() => { swipeStart.current = null; }}
            >
              <button className="lightbox-arrow" type="button" aria-label="Previous photo" onClick={() => navigateLightbox(-1)}>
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
              <button className="lightbox-arrow" type="button" aria-label="Next photo" onClick={() => navigateLightbox(1)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
              </button>
            </div>
            <div className="lightbox-caption">
              <time dateTime={lightboxPhoto.date}>{formatPhotoDate(lightboxPhoto.date)}</time>
              <p>{lightboxPhoto.caption}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
