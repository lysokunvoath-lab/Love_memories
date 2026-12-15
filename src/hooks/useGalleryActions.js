import { supabase } from "../lib/supabase";
import { deleteStoredMedia, fetchGalleryMemories, storageBucket } from "../lib/memories";
import { getErrorMessage } from "../lib/errors";

export function useGalleryActions({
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
}) {
  async function handleDeleteMemory() {
    if (!supabase || !gallery || !selectedDay || busy) return;

    const memoryToDelete = selectedDay;
    if (!window.confirm(`Permanently delete "${memoryToDelete.title}" and all its photos and videos?`)) return;

    const paths = memoryToDelete.media.map(media => media.storagePath);
    let storageRemovalAttempted = false;
    setBusy(true);
    setError("");

    try {
      storageRemovalAttempted = paths.length > 0;
      await deleteStoredMedia(paths);

      const { error: deleteError } = await supabase
        .from("memories")
        .delete()
        .eq("id", memoryToDelete.id)
        .eq("gallery_id", gallery.id)
        .select("id")
        .single();

      if (deleteError) throw deleteError;

      setMemories(current => current.filter(memory => memory.id !== memoryToDelete.id));
      setSelectedDay(null);
      setIsEditingMedia(false);
      setSelectedMediaIds([]);
    } catch (deleteError) {
      const partialMessage = storageRemovalAttempted ? " Some media may already have been removed." : "";
      setError(`Could not delete this memory: ${getErrorMessage(deleteError)}${partialMessage}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMedia(event) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";

    if (!supabase || !gallery || !selectedDay || busy || files.length === 0) return;

    const memoryId = selectedDay.id;
    const uploadedPaths = [];
    setBusy(true);
    setError("");

    try {
      for (const file of files) {
        const safeName = file.name.replace(/[^\w.-]+/g, "_");
        const storagePath = `${gallery.id}/${memoryId}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from(storageBucket)
          .upload(storagePath, file, {
            cacheControl: "3600",
            contentType: file.type,
            upsert: false
          });

        if (uploadError) throw uploadError;
        uploadedPaths.push(storagePath);

        const { error: metadataError } = await supabase.from("media").insert({
          memory_id: memoryId,
          storage_path: storagePath,
          media_type: file.type.startsWith("video/") ? "video" : "image",
          original_name: file.name,
          mime_type: file.type || null,
          size_bytes: file.size
        });

        if (metadataError) throw metadataError;
      }

      const updatedMemories = await fetchGalleryMemories(gallery.id);
      setMemories(updatedMemories);
      setSelectedDay(updatedMemories.find(memory => memory.id === memoryId) ?? null);
    } catch (uploadError) {
      const cleanupErrors = [];
      if (uploadedPaths.length > 0) {
        const { error: metadataCleanupError } = await supabase
          .from("media")
          .delete()
          .eq("memory_id", memoryId)
          .in("storage_path", uploadedPaths);

        if (metadataCleanupError) {
          cleanupErrors.push(`media record cleanup failed: ${metadataCleanupError.message}`);
        } else {
          const { error: storageCleanupError } = await supabase.storage
            .from(storageBucket)
            .remove(uploadedPaths);
          if (storageCleanupError) cleanupErrors.push(`file cleanup failed: ${storageCleanupError.message}`);
        }
      }

      const cleanupMessage = cleanupErrors.length > 0 ? ` (${cleanupErrors.join("; ")})` : "";
      setError(`Could not add photos or videos: ${getErrorMessage(uploadError)}${cleanupMessage}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMedia(mediaToDeleteOrItems) {
    if (!supabase || !gallery || !selectedDay || busy) return;
    const mediaToDelete = Array.isArray(mediaToDeleteOrItems)
      ? mediaToDeleteOrItems
      : [mediaToDeleteOrItems];
    if (mediaToDelete.length === 0) return;

    const confirmation = mediaToDelete.length === 1
      ? `Permanently remove this ${mediaToDelete[0].type} from "${selectedDay.title}"?`
      : `Permanently remove these ${mediaToDelete.length} photos and videos from "${selectedDay.title}"?`;
    if (!window.confirm(confirmation)) return;

    const memoryId = selectedDay.id;
    let storageRemovalAttempted = false;
    setBusy(true);
    setError("");

    try {
      storageRemovalAttempted = true;
      await deleteStoredMedia(mediaToDelete.map(media => media.storagePath));

      const { data: deletedRows, error: deleteError } = await supabase
        .from("media")
        .delete()
        .in("id", mediaToDelete.map(media => media.id))
        .eq("memory_id", memoryId)
        .select("id");

      if (deleteError) throw deleteError;
      if ((deletedRows ?? []).length !== mediaToDelete.length) {
        throw new Error("Some selected media records could not be deleted.");
      }

      const deletedMediaIds = new Set(mediaToDelete.map(media => media.id));
      setMemories(current => current.map(memory => (
        memory.id === memoryId
          ? { ...memory, media: memory.media.filter(media => !deletedMediaIds.has(media.id)) }
          : memory
      )));
      setSelectedDay(current => current?.id === memoryId
        ? { ...current, media: current.media.filter(media => !deletedMediaIds.has(media.id)) }
        : current);
      setSelectedMediaIds(current => current.filter(id => !deletedMediaIds.has(id)));
    } catch (deleteError) {
      const partialMessage = storageRemovalAttempted ? " Some files may already have been removed." : "";
      setError(`Could not remove ${mediaToDelete.length === 1 ? "this media" : "the selected media"}: ${getErrorMessage(deleteError)}${partialMessage}`);
    } finally {
      setBusy(false);
    }
  }

  function toggleMediaSelection(mediaId) {
    setSelectedMediaIds(current => current.includes(mediaId)
      ? current.filter(id => id !== mediaId)
      : [...current, mediaId]);
  }

  function toggleMediaEditing() {
    setIsEditingMedia(current => !current);
    setSelectedMediaIds([]);
  }

  async function handleDeleteAlbum() {
    if (!supabase || !gallery || busy) return;

    const galleryToDelete = gallery;
    if (!window.confirm("Permanently delete the entire album and all its memories, photos, and videos?")) return;

    let storageRemovalAttempted = false;
    setBusy(true);
    setError("");

    try {
      const { data: memoryRows, error: memoriesError } = await supabase
        .from("memories")
        .select("media(storage_path)")
        .eq("gallery_id", galleryToDelete.id);

      if (memoriesError) throw memoriesError;

      const paths = (memoryRows ?? []).flatMap(memory => (memory.media ?? []).map(media => media.storage_path));
      storageRemovalAttempted = paths.length > 0;
      await deleteStoredMedia(paths);

      const { error: deleteError } = await supabase
        .from("galleries")
        .delete()
        .eq("id", galleryToDelete.id)
        .select("id")
        .single();

      if (deleteError) throw deleteError;

      setGallery(null);
      setMemories([]);
      setSelectedDay(null);
      setGateState("locked");
    } catch (deleteError) {
      const partialMessage = storageRemovalAttempted ? " Some media may already have been removed." : "";
      setError(`Could not delete the album: ${getErrorMessage(deleteError)}${partialMessage}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!supabase || !gallery) return;

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const date = String(form.get("date") ?? "");
    const title = String(form.get("title") ?? "").trim();
    if (!date || !title) return;

    setBusy(true);
    setFormError("");
    let memoryId = null;
    const uploadedPaths = [];

    try {
      const { data: memory, error: memoryError } = await supabase
        .from("memories")
        .insert({
          gallery_id: gallery.id,
          memory_date: date,
          title,
          location: String(form.get("location") ?? "").trim() || null,
          note: String(form.get("note") ?? "").trim() || null
        })
        .select("id")
        .single();

      if (memoryError) throw memoryError;
      memoryId = memory.id;

      for (const { file } of uploadedFiles) {
        const safeName = file.name.replace(/[^\w.-]+/g, "_");
        const storagePath = `${gallery.id}/${memory.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from(storageBucket)
          .upload(storagePath, file, {
            cacheControl: "3600",
            contentType: file.type,
            upsert: false
          });

        if (uploadError) throw uploadError;
        uploadedPaths.push(storagePath);

        const { error: metadataError } = await supabase.from("media").insert({
          memory_id: memory.id,
          storage_path: storagePath,
          media_type: file.type.startsWith("video/") ? "video" : "image",
          original_name: file.name,
          mime_type: file.type || null,
          size_bytes: file.size
        });

        if (metadataError) throw metadataError;
      }

      const updatedMemories = await fetchGalleryMemories(gallery.id);
      setMemories(updatedMemories);
      formElement.reset();
      setUploadedFiles([]);
      closeDialog();
    } catch (saveError) {
      const cleanupErrors = [];
      if (uploadedPaths.length > 0) {
        const { error: removeError } = await supabase.storage.from(storageBucket).remove(uploadedPaths);
        if (removeError) cleanupErrors.push(`file cleanup failed: ${removeError.message}`);
      }
      if (memoryId) {
        const { error: deleteError } = await supabase.from("memories").delete().eq("id", memoryId);
        if (deleteError) cleanupErrors.push(`memory cleanup failed: ${deleteError.message}`);
      }
      const cleanupMessage = cleanupErrors.length > 0 ? ` (${cleanupErrors.join("; ")})` : "";
      setFormError(`Could not save this memory: ${getErrorMessage(saveError)}${cleanupMessage}`);
    } finally {
      setBusy(false);
    }
  }

  return {
    handleDeleteMemory,
    handleAddMedia,
    handleDeleteMedia,
    handleDeleteAlbum,
    handleSubmit,
    toggleMediaSelection,
    toggleMediaEditing
  };
}
