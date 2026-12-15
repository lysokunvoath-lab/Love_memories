import { supabase } from "./supabase";

export const storageBucket = "memory-media";
const signedUrlLifetime = 60 * 60 * 24;

export async function fetchGalleryMemories(galleryId) {
  const { data, error } = await supabase
    .from("memories")
    .select("id, gallery_id, memory_date, title, location, note, media(id, storage_path, media_type, original_name, sort_order)")
    .eq("gallery_id", galleryId)
    .order("memory_date", { ascending: true });

  if (error) throw error;

  const paths = (data ?? []).flatMap(memory => (memory.media ?? []).map(media => media.storage_path));
  let urlsByPath = new Map();

  if (paths.length > 0) {
    const { data: signedUrls, error: signedUrlError } = await supabase
      .storage
      .from(storageBucket)
      .createSignedUrls(paths, signedUrlLifetime);

    if (signedUrlError) throw signedUrlError;
    urlsByPath = new Map((signedUrls ?? []).map(item => [item.path, item.signedUrl]));
  }

  return (data ?? []).map(memory => ({
    id: memory.id,
    galleryId: memory.gallery_id,
    date: memory.memory_date,
    title: memory.title,
    location: memory.location ?? "",
    note: memory.note ?? "",
    media: (memory.media ?? [])
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(media => {
        const url = urlsByPath.get(media.storage_path);
        if (!url) throw new Error(`Could not create a viewing link for ${media.original_name || "a memory file"}.`);
        return {
          id: media.id,
          url,
          storagePath: media.storage_path,
          type: media.media_type,
          originalName: media.original_name
        };
      })
  }));
}

export async function deleteStoredMedia(paths) {
  if (paths.length === 0) return;

  const { error } = await supabase.storage.from(storageBucket).remove(paths);
  if (error) throw error;
}
