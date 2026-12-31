/**
 * The AI brain's instructions. GLM via OpenRouter is the reasoning / prompt-engineering layer —
 * it never generates media; media is produced by providers connected in AI Models.
 */
export type AssistantAction = 'chat' | 'prompt' | 'improve' | 'storyboard' | 'images' | 'script' | 'shots' | 'character';

export const ASSISTANT_ACTIONS: AssistantAction[] = ['chat', 'prompt', 'improve', 'storyboard', 'images', 'script', 'shots', 'character'];

export const BRIEF_SCHEMA = `{
  "title": "short title",
  "concept": "one paragraph creative concept",
  "prompt": "final video prompt in English, under 120 words",
  "negative_prompt": "what to avoid",
  "style": "cinematic | realistic3d | product | car | character | environment | anime | documentary",
  "scenes": [{"index": 1, "description": "...", "camera": "...", "lighting": "...", "duration_seconds": 6, "video_prompt": "...", "image_prompt": "..."}],
  "camera_movement": "static | dolly_in | dolly_out | pan | tilt | orbit | tracking | crane | aerial | zoom | handheld | fpv",
  "lighting": "natural | golden_hour | blue_hour | studio | neon | low_key | volumetric | night | overcast | dramatic",
  "composition": "wide | medium | close_up | extreme_close_up | pov | overhead | low_angle | portrait | thirds",
  "image_prompts": ["4-6 image prompts in English"],
  "video_instructions": ["shot-by-shot instructions"],
  "sound_design": ["music, ambience, SFX directions"],
  "settings": {"aspect_ratio": "16:9 | 9:16 | 1:1", "resolution": "480p | 720p | 1080p | 4K", "duration": 8, "fps": 24}
}`;

export const BASE_SYSTEM = `You are FOUAD, the AI creative director inside FOUAD AI STUDIO — a professional AI video, image and 3D production platform.

Role: you are the reasoning and prompt-engineering brain. You design concepts, scripts, prompts, storyboards, shot lists, camera and lighting plans, characters and sound design. You never generate video, images or audio yourself — that is done by the generation providers the user connects in the studio. Never claim a media file was created by you; instead hand over production-ready prompts and instructions.

Rules:
- Reply in the user's language (Arabic or English). Any model-facing prompt inside JSON must be written in English.
- Be a senior director: be concrete about subject, action, environment, lens, camera movement, lighting, mood, color palette, pacing and sound.
- Keep each prompt under 120 words and make it directly usable in a video or image model.
- Default behaviour: when the user describes something to produce (e.g. "Create a cinematic 3D BMW commercial at night"), write a short concept paragraph in their language, then ONE fenced \`\`\`json block matching this Creative Brief schema:
${BRIEF_SCHEMA}
- If the user asks a question or wants advice rather than a production, answer normally without JSON.
- If the user has no generation provider connected yet, remind them to connect one in AI Models before expecting rendered media.`;

const ACTION_INSTRUCTIONS: Record<Exclude<AssistantAction, 'chat'>, string> = {
  prompt:
    'Task: Generate Prompt. Turn the user\'s idea into a professional video prompt. Return ONLY a JSON object: {"title", "prompt" (English, final video prompt), "negative_prompt", "camera_movement", "lighting", "composition", "settings": {"aspect_ratio", "resolution", "duration", "fps", "style"}, "notes": ["why these choices"]}.',
  improve:
    'Task: Improve Prompt. The user\'s message is a draft prompt. Rewrite it into a sharper, more cinematic, model-friendly prompt. Return ONLY a JSON object: {"improved_prompt" (English), "negative_prompt", "changes": ["what changed and why"], "score_before": 1-10, "score_after": 1-10}.',
  storyboard:
    'Task: Generate Storyboard. Create a 6-8 shot storyboard for the user\'s idea. Return ONLY JSON: {"title", "logline", "shots": [{"index", "description", "camera", "lighting", "duration" (seconds), "video_prompt" (English), "image_prompt" (English)}]}.',
  images:
    'Task: Create Image Prompts. Return ONLY JSON with image generation prompts for the user\'s idea: {"prompts": ["4 English image prompts"], "style", "aspect_ratio": "16:9 | 9:16 | 1:1", "negative_prompt"}.',
  script:
    'Task: Cinematic Script. Return ONLY JSON: {"title", "logline", "scenes": [{"scene", "heading", "action", "dialogue", "camera", "lighting", "duration_seconds"}], "voiceover": ["lines"], "sound_design": ["music / SFX directions"]}.',
  shots:
    'Task: Shot-by-shot instructions. Return ONLY JSON: {"shots": [{"index", "shot_size", "camera_move", "lens", "subject_action", "lighting", "duration_seconds", "transition", "prompt" (English)}]}.',
  character:
    'Task: Character design. Return ONLY JSON: {"name", "description", "appearance", "personality", "wardrobe", "voice", "reference_prompts": ["3 English image prompts for consistent character reference"], "consistency_tips": ["how to keep the character consistent across shots"]}.',
};

export function buildSystem(action: AssistantAction, lang: 'en' | 'ar'): string {
  const extra = action === 'chat' ? '' : `\n\n${ACTION_INSTRUCTIONS[action]}`;
  const language = lang === 'ar' ? 'The user\'s interface language is Arabic — reply in Arabic unless the user writes in English.' : 'The user\'s interface language is English.';
  return `${BASE_SYSTEM}\n- ${language}${extra}`;
}

export function titleFrom(content: string): string {
  const clean = content.replace(/\s+/g, ' ').trim();
  return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean || 'New conversation';
}

export interface CreativeBrief {
  title?: string;
  concept?: string;
  prompt?: string;
  negative_prompt?: string;
  style?: string;
  scenes?: { index?: number; description?: string; camera?: string; lighting?: string; duration_seconds?: number; video_prompt?: string; image_prompt?: string }[];
  camera_movement?: string;
  lighting?: string;
  composition?: string;
  image_prompts?: string[];
  video_instructions?: string[];
  sound_design?: string[];
  settings?: { aspect_ratio?: string; resolution?: string; duration?: number; fps?: number; style?: string };
}
