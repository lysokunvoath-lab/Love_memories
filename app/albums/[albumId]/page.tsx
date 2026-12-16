import AlbumDetail from "./AlbumDetail";

export default async function AlbumPage({
  params,
}: {
  params: Promise<{ albumId: string }>;
}) {
  const { albumId } = await params;
  return <AlbumDetail albumId={albumId} />;
}
