/** Data model for the Video Editor (client-only; persisted in `Project.data` and in the autosave draft). */

export type FilterId = 'none' | 'warm' | 'cool' | 'noir' | 'vivid' | 'dreamy' | 'mono' | 'sepia' | 'contrast';
export type TransitionId = 'none' | 'fade' | 'slide' | 'zoom';
export type ClipType = 'video' | 'image' | 'audio' | 'text';
export type TrackKind = 'video' | 'audio' | 'text';
export type AspectId = '16:9' | '9:16' | '1:1';

export interface Grade {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
}

/** Per-property [start, end] values animated across the clip with ease-in-out. */
export interface Keyframes {
  opacity?: [number, number];
  scale?: [number, number];
  x?: [number, number];
  y?: [number, number];
}

export interface TextStyle {
  content: string;
  fontSize: number;
  color: string;
  background: string;
  /** Normalised centre position (0..1 of the canvas width / height). */
  x: number;
  y: number;
  font: string;
}

export interface Clip {
  id: string;
  trackId: string;
  assetId?: string;
  type: ClipType;
  /** Timeline position (seconds). */
  start: number;
  duration: number;
  /** Source offset (seconds in the asset). */
  inPoint: number;
  speed: number;
  volume: number;
  muted: boolean;
  transition: TransitionId;
  transitionDuration: number;
  filter: FilterId;
  grade: Grade;
  opacity: number;
  keyframes: Keyframes;
  text?: TextStyle;
  /** Display name (asset name) so the timeline works without the asset map. */
  name?: string;
  /** Duration of the source asset (seconds) when known — bounds trimming. */
  sourceDuration?: number | null;
}

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  muted: boolean;
  clips: Clip[];
}

export interface TimelineProject {
  name: string;
  aspect: AspectId;
  fps: number;
  tracks: Track[];
  /** Timeline length in seconds (max clip end, minimum 10 s). */
  duration: number;
}

/** Autosaved in localStorage by the page (`useLocalStorage`). */
export interface EditorDraft {
  version: 1;
  project: TimelineProject;
  projectId: string | null;
  savedAt: number | null;
}

export interface SrtCue {
  start: number;
  end: number;
  text: string;
}
