import { requireUser } from '@/lib/auth';
import { ApiError, h, readParam } from '@/lib/http';
import { assetFilePath, getAsset } from '@/lib/repos/content';
import { serveFile } from '@/lib/media';

/** Streams an asset with Range support; ?download=1 forces a download with its name. */
export const GET = h(async (req, ctx) => {
  const user = await requireUser();
  const asset = getAsset(await readParam(ctx, 'id'), user.id);
  if (!asset) throw new ApiError(404, 'Asset not found', 'NOT_FOUND');
  const download = req.nextUrl.searchParams.get('download') === '1';
  return serveFile(req, assetFilePath(asset.fileName), asset.mime, { download, fileName: asset.name });
});
