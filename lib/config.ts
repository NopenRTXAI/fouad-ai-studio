import path from 'node:path';
import fs from 'node:fs';

export const APP_NAME = 'FOUAD AI STUDIO';

/** Root folder for all runtime data (database, media, encryption key). */
export const DATA_DIR = process.env.FOUAD_DATA_DIR
  ? path.resolve(process.env.FOUAD_DATA_DIR)
  : path.join(process.cwd(), 'data');

export const DB_PATH = path.join(DATA_DIR, 'fouad.db');
export const ASSETS_DIR = path.join(DATA_DIR, 'assets');
export const EXPORTS_DIR = path.join(DATA_DIR, 'exports');
export const TMP_DIR = path.join(DATA_DIR, 'tmp');
export const SECRET_KEY_FILE = path.join(DATA_DIR, '.secret-key');

/** Default reasoning / prompt-engineering model used for the AI brain. */
export const DEFAULT_TEXT_MODEL = 'z-ai/glm-5.3:free';

export const OPENROUTER_BASE_URL = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';

/** OpenRouter model used for the built-in "OpenRouter Images" provider by default. */
export const DEFAULT_OPENROUTER_IMAGE_MODEL = 'google/gemini-2.5-flash-image';

/** OpenRouter video-output model used by the built-in "OpenRouter Video" provider by default. */
export const DEFAULT_OPENROUTER_VIDEO_MODEL = 'google/gemini-omni-1.2-flash';

export const MAX_UPLOAD_BYTES = 400 * 1024 * 1024;
export const MAX_JOB_RUNTIME_MS = 25 * 60 * 1000;

export function ensureDirs(): void {
  for (const dir of [DATA_DIR, ASSETS_DIR, EXPORTS_DIR, TMP_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
