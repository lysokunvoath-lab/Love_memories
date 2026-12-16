import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { GalleryAlbum, GalleryData, GalleryPhoto } from "@/lib/gallery-types";
import { isUnlockTokenValid, unlockCookieName } from "@/lib/unlock-session";

const storageBucket = "memory-media";
const signedUrlLifetime = 60 * 60 * 24;

export const dynamic = "force-dynamic";

function emptyGallery(title: string | null): GalleryData {
  return { galleryTitle: title, photos: [], albums: [], placesCount: 0 };
}

export async function GET(request: NextRequest) {
  const anniversaryDate = process.env.VITE_ANNIVERSARY_DATE;
  if (!anniversaryDate || !isUnlockTokenValid(request.cookies.get(unlockCookieName)?.value, anniversaryDate)) {
    return NextResponse.json(
      { error: "Unlock the gallery before requesting its photos." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json(
      { error: "Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the server environment." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
  });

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
    if (!memories.length) {
      return NextResponse.json(emptyGallery(gallery.title), { headers: { "Cache-Control": "no-store" } });
    }

    const photosOnly = memories.flatMap((memory) =>
      memory.media
        .filter((media) => media.media_type === "image")
        .sort((a, b) => a.sort_order - b.sort_order),
    );
    const paths = [...new Set(photosOnly.map((media) => media.storage_path))];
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

    const photosByMemory = new Map<string, GalleryPhoto[]>();
    for (const media of photosOnly) {
      const memory = memories.find((item) => item.id === media.memory_id);
      const src = urlsByPath.get(media.storage_path);
      if (!memory) throw new Error("A media record is not linked to a gallery memory.");
      if (!src) throw new Error("Could not create a viewing link for a stored photo.");

      const photo: GalleryPhoto = {
        id: media.id,
        src,
        downloadName: media.original_name || `${media.id}.jpg`,
        date: memory.memory_date,
        albumId: memory.id,
        albumTitle: memory.title,
        caption: memory.note || memory.location || "",
      };
      const memoryPhotos = photosByMemory.get(memory.id) ?? [];
      memoryPhotos.push(photo);
      photosByMemory.set(memory.id, memoryPhotos);
    }

    const albums: GalleryAlbum[] = memories.flatMap((memory) => {
      const memoryPhotos = photosByMemory.get(memory.id);
      if (!memoryPhotos?.length) return [];
      return [{
        id: memory.id,
        title: memory.title,
        description: memory.note?.trim() || memory.location?.trim() || "",
        coverSrc: memoryPhotos[0].src,
        count: memoryPhotos.length,
      }];
    });
    const locations = new Set(
      memories.map((memory) => memory.location?.trim()).filter((location): location is string => Boolean(location)),
    );

    const result: GalleryData = {
      galleryTitle: gallery.title,
      photos: memories.flatMap((memory) => photosByMemory.get(memory.id) ?? []),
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
