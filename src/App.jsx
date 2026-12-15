import React, { useEffect, useRef, useState } from "react";
import { supabase, supabaseConfigError } from "./lib/supabase";
import { fetchGalleryMemories } from "./lib/memories";
import { getErrorMessage } from "./lib/errors";
import { useGalleryActions } from "./hooks/useGalleryActions";

const expectedAnniversary = import.meta.env.VITE_ANNIVERSARY_DATE;
const appConfigError = supabaseConfigError || (!expectedAnniversary
  ? "Set VITE_ANNIVERSARY_DATE in .env to the anniversary date, then restart Vite."
  : null);

function formatDate(dateString) {
  const date = new Date(`${dateString}T12:00:00`);
  return {
    day: date.toLocaleDateString("en-US", { day: "2-digit" }),
    month: date.toLocaleDateString("en-US", { month: "short" }),
    year: date.toLocaleDateString("en-US", { year: "numeric" }),
    weekday: date.toLocaleDateString("en-US", { weekday: "long" }),
    long: date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
  };
}

function Media({ media, className = "" }) {
  if (media.type === "video") {
    return <video className={className} src={media.url} muted controls playsInline />;
  }
  return <img className={className} src={media.url} alt={media.originalName || ""} loading="lazy" />;
}

function App() {
  const [gateState, setGateState] = useState("locked");
  const [gateMessage, setGateMessage] = useState("");
  const [gallery, setGallery] = useState(null);
  const [memories, setMemories] = useState([]);
  const [view, setView] = useState("grid");
  const [selectedDay, setSelectedDay] = useState(null);
  const [isEditingMedia, setIsEditingMedia] = useState(false);
  const [selectedMediaIds, setSelectedMediaIds] = useState([]);
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [lightboxMedia, setLightboxMedia] = useState(null);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [loadingMemories, setLoadingMemories] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [anniversaryInput, setAnniversaryInput] = useState("");
  const dialogRef = useRef(null);
  const lightboxRef = useRef(null);
  const swipeStartRef = useRef(null);

  useEffect(() => {
    if (gateState !== "unlocked" || !supabase) {
      setGallery(null);
      setMemories([]);
      setLoadingGallery(false);
      return undefined;
    }

    let active = true;
    setGallery(null);
    setMemories([]);
    setLoadingGallery(true);
    setError("");

    (async () => {
      const { data: existingGallery, error: galleryError } = await supabase
        .from("galleries")
        .select("id, title")
        .limit(1)
        .maybeSingle();

      if (galleryError) throw galleryError;
      let nextGallery = existingGallery;
      if (!nextGallery) {
        const { data, error: createError } = await supabase
          .from("galleries")
          .insert({ title: "You & Me" })
          .select("id, title")
          .single();

        if (createError) throw createError;
        nextGallery = data;
      }

      if (active) {
        setGallery(nextGallery);
      }
    })()
      .catch(galleryError => {
        if (active) setError(`Could not load your gallery: ${getErrorMessage(galleryError)}`);
      })
      .finally(() => {
        if (active) setLoadingGallery(false);
      });

    return () => {
      active = false;
    };
  }, [gateState]);

  useEffect(() => {
    if (!gallery || !supabase) {
      setLoadingMemories(false);
      return undefined;
    }

    let active = true;
    setLoadingMemories(true);
    setError("");

    fetchGalleryMemories(gallery.id)
      .then(data => {
        if (active) setMemories(data);
      })
      .catch(loadError => {
        if (active) setError(`Could not load memories: ${getErrorMessage(loadError)}`);
      })
      .finally(() => {
        if (active) setLoadingMemories(false);
      });

    return () => {
      active = false;
    };
  }, [gallery?.id]);

  useEffect(() => () => {
    uploadedFiles.forEach(({ previewUrl }) => URL.revokeObjectURL(previewUrl));
  }, [uploadedFiles]);

  const sortedMemories = [...memories].sort((a, b) => a.date.localeCompare(b.date));
  const lightboxIndex = selectedDay && lightboxMedia
    ? selectedDay.media.findIndex(media => media.id === lightboxMedia.id)
    : -1;

  function openDialog() {
    setFormError("");
    dialogRef.current?.showModal();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  function openLightbox(media) {
    setLightboxMedia(media);
    lightboxRef.current?.showModal();
  }

  function navigateLightbox(direction) {
    if (!selectedDay || !lightboxMedia) return;
    const currentIndex = selectedDay.media.findIndex(media => media.id === lightboxMedia.id);
    if (currentIndex < 0) return;

    const nextIndex = currentIndex + direction;
    if (nextIndex < 0 || nextIndex >= selectedDay.media.length) return;
    setLightboxMedia(selectedDay.media[nextIndex]);
  }

  function handleLightboxPointerDown(event) {
    if (event.pointerType === "mouse") {
      swipeStartRef.current = null;
      return;
    }

    if (event.target instanceof HTMLVideoElement) {
      const bounds = event.target.getBoundingClientRect();
      if (event.clientY >= bounds.bottom - 56) return;
    }

    swipeStartRef.current = { x: event.clientX, y: event.clientY };
  }

  function handleLightboxPointerUp(event) {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;

    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) < 55 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;

    navigateLightbox(deltaX < 0 ? 1 : -1);
  }

  function handleFiles(event) {
    uploadedFiles.forEach(({ previewUrl }) => URL.revokeObjectURL(previewUrl));
    setUploadedFiles(Array.from(event.target.files).map(file => ({
      file,
      previewUrl: URL.createObjectURL(file)
    })));
  }

  function handleGateSubmit(event) {
    event.preventDefault();
    setGateMessage("");
    setError("");
    const form = new FormData(event.currentTarget);
    const anniversaryDate = String(form.get("anniversaryDate") ?? "");

    if (anniversaryDate !== expectedAnniversary) {
      setGateState("denied");
      setGateMessage("That date isn't quite right. This little gallery is just for the two of you.");
      return;
    }

    setGateState("unlocked");
    setAnniversaryInput("");
  }

  function handleLockGallery() {
    setGateState("locked");
    setError("");
    setGallery(null);
    setMemories([]);
    setIsEditingMedia(false);
    setSelectedMediaIds([]);
  }

  const {
    handleDeleteMemory,
    handleAddMedia,
    handleDeleteMedia,
    handleDeleteAlbum,
    handleSubmit,
    toggleMediaSelection,
    toggleMediaEditing
  } = useGalleryActions({
    gallery,
    selectedDay,
    uploadedFiles,
    busy,
    setBusy,
    setError,
    setFormError,
    setMemories,
    setSelectedDay,
    setSelectedMediaIds,
    setIsEditingMedia,
    setUploadedFiles,
    setGallery,
    setGateState,
    closeDialog
  });

  return (
    <>
      <div className="grain" aria-hidden="true" />

      <header className="topbar">
        <button className="brand" onClick={() => setSelectedDay(null)} aria-label="Go to memories">
          <span className="brand-mark" aria-hidden="true">♥</span>
          <span>You &amp; Me</span>
        </button>
        {gateState === "unlocked" && (
          <div className="account-actions">
            <span className="account-email">Our private space</span>
            {gallery && (
              <button
                className="danger-button delete-album-button"
                onClick={handleDeleteAlbum}
                disabled={busy}
                aria-label="Delete album"
                title="Delete album"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg>
                <span>Delete album</span>
              </button>
            )}
            <button className="account-button" onClick={handleLockGallery} disabled={busy}>Lock gallery</button>
          </div>
        )}
      </header>

      <main>
        {appConfigError && (
          <section className="account-panel">
            <p className="eyebrow">Setup needed</p>
            <h1>Connect your gallery</h1>
            <p>{appConfigError}</p>
          </section>
        )}

        {!appConfigError && gateState === "denied" && (
          <section className="account-panel">
            <p className="eyebrow">A little mystery</p>
            <h1>This story is for two.</h1>
            <p className="account-description">{gateMessage}</p>
            <button className="save-button create-gallery-button" onClick={() => {
              setGateMessage("");
              setGateState("locked");
            }}>
              Try again
            </button>
          </section>
        )}

        {!appConfigError && gateState !== "denied" && gateState !== "unlocked" && (
          <section className="account-panel">
            <p className="eyebrow">Just for the two of you</p>
            <h1>When did your story begin?</h1>
            <p className="account-description">Enter your anniversary date to open your private gallery.</p>
            <form className="account-form" onSubmit={handleGateSubmit}>
              <label>
                Our anniversary
                <input
                  type="date"
                  name="anniversaryDate"
                  value={anniversaryInput}
                  onChange={event => setAnniversaryInput(event.target.value)}
                  required
                />
              </label>
              {gateMessage && <p className="form-message error-message" role="alert">{gateMessage}</p>}
              <button className="save-button" type="submit" disabled={busy}>
                {busy ? "Checking..." : "Open our memories"}
              </button>
            </form>
          </section>
        )}

        {gateState === "unlocked" && loadingGallery && (
          <section className="account-panel" aria-live="polite">
            <p className="eyebrow">Your little universe</p>
            <h1>Finding your gallery...</h1>
          </section>
        )}

        {gateState === "unlocked" && !loadingGallery && !gallery && (
          <section className="account-panel">
            <p className="eyebrow">A little hiccup</p>
            <h1>We couldn't find your album.</h1>
            <p className="form-message error-message" role="alert">{error || "Check that the Supabase schema and access policies have been applied."}</p>
          </section>
        )}

        {gateState === "unlocked" && gallery && (
          <>
            {error && <p className="app-error" role="alert">{error}</p>}
            {!selectedDay && (
              <>
                <section className="hero">
                  <video className="hero-video" src="/gallaries/6059812664081654829.mp4" autoPlay muted loop playsInline aria-hidden="true" tabIndex={-1} />
                  <div className="hero-copy">
                    <p className="eyebrow">A gallery of us</p>
                    <h1>Moments we<br /><em>keep.</em></h1>
                  </div>
                  <div className="hero-count" aria-live="polite">
                    <strong>{memories.length}</strong>
                    <span>memories<br />together</span>
                  </div>
                </section>

                <section className="timeline-section">
                  <div className="timeline-heading">
                    <h2>{gallery.title || "Our photo album"}</h2>
                    <div className="timeline-actions">
                      <div className="view-controls" aria-label="Timeline controls">
                        <button className={`icon-button ${view === "grid" ? "active" : ""}`} onClick={() => setView("grid")} aria-label="Grid view" title="Grid view">
                          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>
                        </button>
                        <button className={`icon-button ${view === "list" ? "active" : ""}`} onClick={() => setView("list")} aria-label="List view" title="List view">
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/></svg>
                        </button>
                      </div>
                      <button className="add-button" onClick={openDialog}>
                        <span aria-hidden="true">+</span>
                        <span>Add memory</span>
                      </button>
                    </div>
                  </div>

                  {loadingMemories ? (
                    <p className="empty-state" aria-live="polite">Gathering your memories...</p>
                  ) : memories.length === 0 ? (
                    <p className="empty-state">Your album is waiting for its first moment.</p>
                  ) : (
                    <div className={`timeline ${view === "list" ? "list-view" : ""}`}>
                      {sortedMemories.map(memory => {
                        const date = formatDate(memory.date);
                        const cover = memory.media[0];
                        return (
                          <button className="memory-card" key={memory.id} onClick={() => setSelectedDay(memory)} aria-label={`Open ${memory.title}`}>
                            <div className="memory-image">
                              {cover && <Media media={cover} />}
                              <div className="memory-date">
                                <strong>{date.day}</strong>
                                <span>{date.month} {date.year}</span>
                              </div>
                            </div>
                            <div className="memory-caption">
                              <div>
                                <h3>{memory.title}</h3>
                                <p>{memory.location || "A special place"}</p>
                              </div>
                              <span className="media-count">{memory.media.length} {memory.media.length === 1 ? "moment" : "moments"}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}

            {selectedDay && (
              <section className="day-view">
                <div className="day-toolbar">
                  <button className="back-button" onClick={() => {
                    setSelectedDay(null);
                    setIsEditingMedia(false);
                    setSelectedMediaIds([]);
                  }}>
                    <span aria-hidden="true">←</span> Back to timeline
                  </button>
                  <div className="day-edit-actions">
                    {isEditingMedia ? (
                      <>
                        <label className={`add-button photo-add-button ${busy ? "disabled" : ""}`}>
                          <span aria-hidden="true">+</span>
                          <span>{busy ? "Working..." : "Add photos or videos"}</span>
                          <input
                            type="file"
                            accept="image/*,video/*"
                            multiple
                            onChange={handleAddMedia}
                            disabled={busy}
                            aria-label="Add photos or videos to this memory"
                          />
                        </label>
                        <button
                          className="danger-button remove-selected-button"
                          onClick={() => handleDeleteMedia(selectedDay.media.filter(media => selectedMediaIds.includes(media.id)))}
                          disabled={busy || selectedMediaIds.length === 0}
                        >
                          Remove selected ({selectedMediaIds.length})
                        </button>
                        <button className="add-button edit-done-button" onClick={toggleMediaEditing} disabled={busy}>
                          Done
                        </button>
                      </>
                    ) : (
                      <button className="add-button edit-media-button" onClick={toggleMediaEditing} disabled={busy}>
                        Edit
                      </button>
                    )}
                    <button className="danger-button delete-memory-button" onClick={handleDeleteMemory} disabled={busy}>
                      Delete memory
                    </button>
                  </div>
                </div>
                <div className="day-header">
                  <div>
                    <p className="eyebrow">{formatDate(selectedDay.date).weekday}</p>
                    <h2>{formatDate(selectedDay.date).long}</h2>
                  </div>
                  <p className="day-location">{selectedDay.location}</p>
                </div>
                <h3 className="day-memory-title">{selectedDay.title}</h3>
                <div className="day-gallery">
                  {selectedDay.media.map((media, index) => (
                    <div
                      className={`day-media ${index === 0 && selectedDay.media.length > 1 ? "wide" : ""} ${isEditingMedia ? "editing" : ""}`}
                      key={media.id}
                      onClick={() => {
                        if (!isEditingMedia) openLightbox(media);
                      }}
                    >
                      <Media media={media} />
                      {isEditingMedia && (
                        <>
                          <label className={`media-select ${selectedMediaIds.includes(media.id) ? "selected" : ""}`} onClick={event => event.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selectedMediaIds.includes(media.id)}
                              onChange={() => toggleMediaSelection(media.id)}
                              disabled={busy}
                              aria-label={`Select ${media.type} from ${selectedDay.title}`}
                            />
                            <span>Select</span>
                          </label>
                          <button
                            className="danger-button remove-media-button"
                            onClick={event => {
                              event.stopPropagation();
                              handleDeleteMedia(media);
                            }}
                            disabled={busy}
                            aria-label={`Remove ${media.type} from ${selectedDay.title}`}
                            title="Remove this media"
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                  {selectedDay.media.length === 0 && (
                    <p className="day-note">No photos or videos in this memory yet. {isEditingMedia ? "Add some above." : "Choose Edit to add some."}</p>
                  )}
                  {selectedDay.note && <p className="day-note">{selectedDay.note}</p>}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <dialog className="memory-dialog" ref={dialogRef}>
        <form className="dialog-shell" onSubmit={handleSubmit}>
          <div className="dialog-header">
            <div>
              <p className="eyebrow">New moment</p>
              <h2>Add a memory</h2>
            </div>
            <button className="close-button" type="button" onClick={closeDialog} aria-label="Close">×</button>
          </div>

          <label>Date<input type="date" name="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
          <label>Title<input type="text" name="title" placeholder="A day to remember" required /></label>
          <label>Location<input type="text" name="location" placeholder="Somewhere special" /></label>
          <label>Note<textarea name="note" rows="3" placeholder="Write about this day..."></textarea></label>
          <label className="file-drop">
            <input type="file" accept="image/*,video/*" multiple onChange={handleFiles} />
            <span className="file-icon" aria-hidden="true">+</span>
            <strong>Add photos or videos</strong>
            <small>{uploadedFiles.length ? `${uploadedFiles.length} file${uploadedFiles.length === 1 ? "" : "s"} selected` : "Choose one or more files"}</small>
          </label>
          <div className="file-preview">
            {uploadedFiles.map(({ file, previewUrl }) => (
              file.type.startsWith("video/")
                ? <video key={`${file.name}-${file.lastModified}`} src={previewUrl} muted />
                : <img key={`${file.name}-${file.lastModified}`} src={previewUrl} alt="" />
            ))}
          </div>
          {formError && <p className="form-message error-message" role="alert">{formError}</p>}
          <button className="save-button" type="submit" disabled={busy}>
            {busy ? "Saving..." : "Save memory"}
          </button>
        </form>
      </dialog>

      <dialog
        className="lightbox"
        ref={lightboxRef}
        onPointerDown={handleLightboxPointerDown}
        onPointerUp={handleLightboxPointerUp}
        onPointerCancel={() => {
          swipeStartRef.current = null;
        }}
      >
        <button className="lightbox-close" onClick={() => lightboxRef.current?.close()} aria-label="Close">×</button>
        {selectedDay && selectedDay.media.length > 1 && (
          <>
            <button
              className="lightbox-nav previous"
              onClick={() => navigateLightbox(-1)}
              disabled={lightboxIndex <= 0}
              aria-label="Previous photo or video"
            >
              ←
            </button>
            <span className="lightbox-count" aria-live="polite">
              {lightboxIndex + 1} / {selectedDay.media.length}
            </span>
            <button
              className="lightbox-nav next"
              onClick={() => navigateLightbox(1)}
              disabled={lightboxIndex >= selectedDay.media.length - 1}
              aria-label="Next photo or video"
            >
              →
            </button>
          </>
        )}
        {lightboxMedia && <Media media={lightboxMedia} />}
      </dialog>
    </>
  );
}

export default App;
