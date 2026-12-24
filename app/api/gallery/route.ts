import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { GalleryAlbum, GalleryData, GalleryMedia, GalleryMediaType } from "@/lib/gallery-types";
import { isUnlockTokenValid, unlockCookieName } from "@/lib/unlock-session";

const storageBucket = "memory-media";
const signedUrlLifetime = 60 * 60 * 24;
const maxUploadBytes = 100 * 1024 * 1024;
const formats: Record<string, {
  mediaType: GalleryMediaType;
  contentType: string;
  acceptedContentTypes: string[];
}> = {
  jpg: { mediaType: "image", contentType: "image/jpeg", acceptedContentTypes: ["image/jpeg", "image/jpg"] },
  jpeg: { mediaType: "image", contentType: "image/jpeg", acceptedContentTypes: ["image/jpeg", "image/jpg"] },
  png: { mediaType: "image", contentType: "image/png", acceptedContentTypes: ["image/png"] },
  webp: { mediaType: "image", contentType: "image/webp", acceptedContentTypes: ["image/webp"] },
  gif: { mediaType: "image", contentType: "image/gif", acceptedContentTypes: ["image/gif"] },
  avif: { mediaType: "image", contentType: "image/avif", acceptedContentTypes: ["image/avif"] },
  mp4: { mediaType: "video", contentType: "video/mp4", acceptedContentTypes: ["video/mp4"] },
  webm: { mediaType: "video", contentType: "video/webm", acceptedContentTypes: ["video/webm"] },
};

type NewMemory = {
  title: string;
  date: string;
  location: string | null;
  note: string | null;
};

type UploadRequestDetails = {
  fileName: string;
  fileSize: number;
  memoryId: string | null;
  newMemory: NewMemory | null;
  format: (typeof formats)[string];
  extension: string;
};

export const dynamic = "force-dynamic";

function getStoredMediaType(media: { media_type: string; original_name: string | null; storage_path: string }): GalleryMediaType | null {
  const storedType = media.media_type.trim().toLowerCase();
  if (storedType === "image" || storedType.startsWith("image/")) return "image";
  if (storedType === "video" || storedType.startsWith("video/")) return "video";

  const extension = (media.original_name || media.storage_path).toLowerCase().split(".").pop() ?? "";
  return formats[extension]?.mediaType ?? null;
}

function emptyGallery(title: string | null): GalleryData {
  return { galleryTitle: title, media: [], albums: [], placesCount: 0 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseNewMemory(value: unknown): NewMemory | null {
  if (!isRecord(value)) return null;
  const { title, date, location, note } = value;
  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.trim().length > 120 ||
    typeof date !== "string" ||
    !isCalendarDate(date) ||
    !(location === null || typeof location === "string") ||
    !(note === null || typeof note === "string") ||
    (typeof location === "string" && location.length > 120) ||
    (typeof note === "string" && note.length > 1000)
  ) {
    return null;
  }
  return {
    title: title.trim(),
    date,
    location: typeof location === "string" ? location.trim() || null : null,
    note: typeof note === "string" ? note.trim() || null : null,
  };
}

function unlocked(request: NextRequest) {
  const anniversaryDate = process.env.VITE_ANNIVERSARY_DATE;
  return Boolean(
    anniversaryDate &&
    isUnlockTokenValid(request.cookies.get(unlockCookieName)?.value, anniversaryDate),
  );
}

function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

function getSupabaseClient(requireServiceRole: boolean) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = requireServiceRole
    ? process.env.SUPABASE_SERVICE_ROLE_KEY
    : process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient<Database>(url, key, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  });
}

function managementError(request: NextRequest) {
  if (!unlocked(request)) {
    return NextResponse.json({ error: "Unlock the gallery before managing its media." }, { status: 401 });
  }
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Gallery changes must come from this site." }, { status: 403 });
  }
  if (!process.env.VITE_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Gallery management is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server." },
      { status: 503 },
    );
  }
  return null;
}

function parseUploadDetails(value: unknown): UploadRequestDetails | null {
  if (!isRecord(value)) return null;
  const { fileName, fileType, fileSize, memoryId, newMemory } = value;
  if (
    typeof fileName !== "string" ||
    fileName.length === 0 ||
    fileName.length > 255 ||
    typeof fileType !== "string" ||
    typeof fileSize !== "number" ||
    !Number.isSafeInteger(fileSize) ||
    fileSize <= 0 ||
    fileSize > maxUploadBytes ||
    !(memoryId === null || (typeof memoryId === "string" && memoryId.length > 0))
  ) {
    return null;
  }

  const extension = fileName.toLowerCase().split(".").pop() ?? "";
  const format = formats[extension];
  if (
    !format ||
    (fileType && fileType !== "application/octet-stream" && !format.acceptedContentTypes.includes(fileType))
  ) {
    return null;
  }

  let parsedNewMemory: NewMemory | null = null;
  if (memoryId === null) {
    parsedNewMemory = parseNewMemory(newMemory);
    if (!parsedNewMemory) return null;
  } else if (newMemory !== null) {
    return null;
  }

  return {
    fileName,
    fileSize,
    memoryId,
    newMemory: parsedNewMemory,
    format,
    extension,
  };
}

async function getGalleryId(client: ReturnType<typeof getSupabaseClient>) {
  if (!client) throw new Error("Supabase is not configured.");
  const { data: gallery, error } = await client
    .from("galleries")
    .select("id")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (gallery) return gallery.id;

  const { data: createdGallery, error: createError } = await client
    .from("galleries")
    .insert({ title: "Our memories" })
    .select("id")
    .single();
  if (createError) throw createError;
  return createdGallery.id;
}

export async function GET(request: NextRequest) {
  if (!unlocked(request)) {
    return NextResponse.json(
      { error: "Unlock the gallery before requesting its media." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabase = getSupabaseClient(false);
  if (!supabase) {
    return NextResponse.json(
      { error: "Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the server environment." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const { data: gallery, error: galleryError } = await supabase
      .from("galleries")
      .select(`
        id,
        title,
        memories(
          id,
          gallery_id,
          memory_date,
          title,
          location,
          note,
          media(id, memory_id, storage_path, media_type, original_name, sort_order)
        )
      `)
      .limit(1)
      .maybeSingle();
    if (galleryError) throw galleryError;
    if (!gallery) {
      return NextResponse.json(emptyGallery(null), { headers: { "Cache-Control": "no-store" } });
    }

    const memories = [...gallery.memories].sort((a, b) => a.memory_date.localeCompare(b.memory_date));
    const mediaRows = memories.flatMap((memory) =>
      memory.media
        .filter((media) => getStoredMediaType(media) !== null)
        .sort((a, b) => a.sort_order - b.sort_order),
    );
    const paths = [...new Set(mediaRows.map((media) => media.storage_path))];
    const urlsByPath = new Map<string, string>();
    if (paths.length) {
      const { data: signedUrls, error: signedUrlError } = await supabase.storage
        .from(storageBucket)
        .createSignedUrls(paths, signedUrlLifetime);
      if (signedUrlError) throw signedUrlError;
      for (const item of signedUrls ?? []) {
        if (item.path && item.signedUrl) urlsByPath.set(item.path, item.signedUrl);
      }
    }

    const memoriesById = new Map(memories.map((memory) => [memory.id, memory]));
    const media: GalleryMedia[] = mediaRows.map((item) => {
      const memory = memoriesById.get(item.memory_id);
      const src = urlsByPath.get(item.storage_path);
      const mediaType = getStoredMediaType(item);
      if (!memory) throw new Error("A media record is not linked to a gallery memory.");
      if (!src) throw new Error("Could not create a viewing link for stored media.");
      if (!mediaType) throw new Error("A gallery file does not have a supported media type.");
      return {
        id: item.id,
        src,
        downloadName: item.original_name || `${item.id}.${item.storage_path.split(".").pop() ?? "jpg"}`,
        date: memory.memory_date,
        albumId: memory.id,
        albumTitle: memory.title,
        caption: memory.note || memory.location || "",
        mediaType,
      };
    });

    const mediaByMemory = new Map<string, GalleryMedia[]>();
    for (const item of media) {
      const items = mediaByMemory.get(item.albumId) ?? [];
      items.push(item);
      mediaByMemory.set(item.albumId, items);
    }

    const albums: GalleryAlbum[] = memories.map((memory) => {
      const items = mediaByMemory.get(memory.id) ?? [];
      const cover = items.find((item) => item.mediaType === "image") ?? items[0] ?? null;
      return {
        id: memory.id,
        title: memory.title,
        description: memory.note?.trim() || memory.location?.trim() || "",
        coverSrc: cover?.src ?? null,
        coverMediaType: cover?.mediaType ?? null,
        count: items.length,
      };
    });
    const locations = new Set(
      memories.map((memory) => memory.location?.trim()).filter((location): location is string => Boolean(location)),
    );

    const result: GalleryData = {
      galleryTitle: gallery.title,
      media,
      albums,
      placesCount: locations.size,
    };
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Could not load the Supabase gallery.", error);
    return NextResponse.json(
      { error: "Could not load gallery data. Check the Supabase table permissions and memory-media bucket." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function POST(request: NextRequest) {
  const accessError = managementError(request);
  if (accessError) return accessError;

  const supabase = getSupabaseClient(true);
  if (!supabase) {
    return NextResponse.json({ error: "Gallery management is not configured." }, { status: 503 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "The media request is not valid JSON." }, { status: 400 });
  }
  if (!isRecord(payload) || typeof payload.action !== "string") {
    return NextResponse.json({ error: "Choose an upload action." }, { status: 400 });
  }

  if (payload.action === "create-album") {
    const memory = parseNewMemory(payload.album);
    if (!memory) {
      return NextResponse.json({ error: "Provide a valid album title, date, and optional details." }, { status: 400 });
    }

    try {
      const galleryId = await getGalleryId(supabase);
      const { data: album, error } = await supabase
        .from("memories")
        .insert({
          gallery_id: galleryId,
          memory_date: memory.date,
          title: memory.title,
          location: memory.location,
          note: memory.note,
        })
        .select("id")
        .single();
      if (error) throw error;
      return NextResponse.json({ albumId: album.id }, { status: 201 });
    } catch (error) {
      console.error("Could not create a Supabase gallery album.", error);
      return NextResponse.json({ error: "Could not create the album. Please try again." }, { status: 502 });
    }
  }

  if (payload.action === "prepare") {
    const details = parseUploadDetails(payload);
    if (!details) {
      return NextResponse.json(
        { error: "Choose a supported image or an MP4/WebM video under 100 MB and provide valid memory details." },
        { status: 400 },
      );
    }

    try {
      if (details.memoryId) {
        const galleryId = await getGalleryId(supabase);
        const { data: memory, error } = await supabase
          .from("memories")
          .select("id")
          .eq("id", details.memoryId)
          .eq("gallery_id", galleryId)
          .maybeSingle();
        if (error) throw error;
        if (!memory) {
          return NextResponse.json({ error: "That memory could not be found." }, { status: 404 });
        }
      }

      const path = `${randomUUID()}.${details.extension}`;
      const { data, error } = await supabase.storage
        .from(storageBucket)
        .createSignedUploadUrl(path);
      if (error) throw error;
      return NextResponse.json({ path, signedUrl: data.signedUrl, contentType: details.format.contentType });
    } catch (error) {
      console.error("Could not prepare a gallery upload.", error);
      return NextResponse.json(
        { error: "Could not prepare the upload. Check the memory-media bucket and its upload limits." },
        { status: 502 },
      );
    }
  }

  if (payload.action === "complete") {
    const details = parseUploadDetails(payload);
    const path = typeof payload.path === "string" ? payload.path : "";
    if (!details || !new RegExp(`^[0-9a-f-]{36}\\.${details.extension}$`, "i").test(path)) {
      return NextResponse.json({ error: "The completed upload details are invalid." }, { status: 400 });
    }

    let newMemoryId: string | null = null;
    try {
      const { data: objectInfo, error: infoError } = await supabase.storage
        .from(storageBucket)
        .info(path);
      if (infoError || objectInfo.size !== details.fileSize) {
        if (infoError) console.error("Could not verify an uploaded gallery file.", infoError);
        return NextResponse.json(
          { error: "The uploaded file could not be verified. Please upload it again." },
          { status: 400 },
        );
      }

      const galleryId = await getGalleryId(supabase);
      if (details.memoryId) {
        const { data: memory, error } = await supabase
          .from("memories")
          .select("id")
          .eq("id", details.memoryId)
          .eq("gallery_id", galleryId)
          .maybeSingle();
        if (error) throw error;
        if (!memory) {
          return NextResponse.json({ error: "That memory could not be found." }, { status: 404 });
        }
      } else {
        const { data: memory, error } = await supabase
          .from("memories")
          .insert({
            gallery_id: galleryId,
            memory_date: details.newMemory!.date,
            title: details.newMemory!.title,
            location: details.newMemory!.location,
            note: details.newMemory!.note,
          })
          .select("id")
          .single();
        if (error) throw error;
        newMemoryId = memory.id;
      }

      const memoryId = details.memoryId ?? newMemoryId;
      if (!memoryId) throw new Error("Could not determine which memory owns the upload.");
      const { data: lastMedia, error: orderError } = await supabase
        .from("media")
        .select("sort_order")
        .eq("memory_id", memoryId)
        .order("sort_order", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (orderError) throw orderError;

      const { error: insertError } = await supabase.from("media").insert({
        memory_id: memoryId,
        storage_path: path,
        media_type: details.format.mediaType,
        original_name: details.fileName,
        sort_order: (lastMedia?.sort_order ?? -1) + 1,
      });
      if (insertError) throw insertError;

      return NextResponse.json({ added: true, memoryId });
    } catch (error) {
      console.error("Could not add media to the Supabase gallery.", error);
      if (newMemoryId) {
        const { error: memoryCleanupError } = await supabase.from("memories").delete().eq("id", newMemoryId);
        if (memoryCleanupError) console.error("Could not remove the empty memory after a failed upload.", memoryCleanupError);
      }
      const { error: fileCleanupError } = await supabase.storage.from(storageBucket).remove([path]);
      if (fileCleanupError) console.error("Could not remove the uploaded file after a failed save.", fileCleanupError);
      return NextResponse.json(
        { error: "The file uploaded, but could not be added to the gallery. Please try again." },
        { status: 502 },
      );
    }
  }

  return NextResponse.json({ error: "Unsupported gallery action." }, { status: 400 });
}

export async function DELETE(request: NextRequest) {
  const accessError = managementError(request);
  if (accessError) return accessError;

  const supabase = getSupabaseClient(true);
  if (!supabase) {
    return NextResponse.json({ error: "Gallery management is not configured." }, { status: 503 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Choose a media item to delete." }, { status: 400 });
  }
  if (isRecord(payload) && typeof payload.albumId === "string") {
    if (!/^[0-9a-f-]{36}$/i.test(payload.albumId)) {
      return NextResponse.json({ error: "Choose a valid album to delete." }, { status: 400 });
    }

    try {
      const galleryId = await getGalleryId(supabase);
      const { data: album, error: albumError } = await supabase
        .from("memories")
        .select("id")
        .eq("id", payload.albumId)
        .eq("gallery_id", galleryId)
        .maybeSingle();
      if (albumError) throw albumError;
      if (!album) return NextResponse.json({ error: "That album could not be found." }, { status: 404 });

      const { data: media, error: mediaError } = await supabase
        .from("media")
        .select("id, storage_path")
        .eq("memory_id", album.id);
      if (mediaError) throw mediaError;

      if (media.length) {
        const { error: deleteMediaError } = await supabase
          .from("media")
          .delete()
          .in("id", media.map((item) => item.id));
        if (deleteMediaError) throw deleteMediaError;
      }

      const { error: deleteAlbumError } = await supabase
        .from("memories")
        .delete()
        .eq("id", album.id)
        .eq("gallery_id", galleryId);
      if (deleteAlbumError) throw deleteAlbumError;

      const warnings: string[] = [];
      const storagePaths = media.map((item) => item.storage_path);
      if (storagePaths.length) {
        const { error: storageError } = await supabase.storage
          .from(storageBucket)
          .remove(storagePaths);
        if (storageError) {
          console.error("The album was deleted but its stored files could not be removed.", storageError);
          warnings.push("The album was deleted, but some stored files could not be removed.");
        }
      }

      return NextResponse.json({ deleted: true, warnings });
    } catch (error) {
      console.error("Could not delete a Supabase gallery album.", error);
      return NextResponse.json({ error: "Could not delete that album. Please try again." }, { status: 502 });
    }
  }
  if (!isRecord(payload) || typeof payload.id !== "string" || !/^[0-9a-f-]{36}$/i.test(payload.id)) {
    return NextResponse.json({ error: "Choose a valid media item to delete." }, { status: 400 });
  }

  try {
    const galleryId = await getGalleryId(supabase);
    const { data: media, error: mediaError } = await supabase
      .from("media")
      .select("id, memory_id, storage_path")
      .eq("id", payload.id)
      .maybeSingle();
    if (mediaError) throw mediaError;
    if (!media) return NextResponse.json({ error: "That media item could not be found." }, { status: 404 });

    const { data: memory, error: memoryError } = await supabase
      .from("memories")
      .select("id")
      .eq("id", media.memory_id)
      .eq("gallery_id", galleryId)
      .maybeSingle();
    if (memoryError) throw memoryError;
    if (!memory) return NextResponse.json({ error: "That media item is not in this gallery." }, { status: 404 });

    const { error: deleteError } = await supabase.from("media").delete().eq("id", media.id);
    if (deleteError) throw deleteError;

    const warnings: string[] = [];
    const { error: storageError } = await supabase.storage.from(storageBucket).remove([media.storage_path]);
    if (storageError) {
      console.error("The media record was deleted but its storage file could not be removed.", storageError);
      warnings.push("The gallery entry was deleted, but its stored file could not be removed.");
    }

    return NextResponse.json({ deleted: true, warnings });
  } catch (error) {
    console.error("Could not delete gallery media.", error);
    return NextResponse.json({ error: "Could not delete that media item. Please try again." }, { status: 502 });
  }
}
