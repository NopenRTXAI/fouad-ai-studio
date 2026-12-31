'use client';

import { ApiClientError } from './api';
import type { AssistantAction, CreativeBrief } from './assistant';

export interface AssistantResult {
  content: string;
  conversationId: string;
  messageId: string;
}

/**
 * Calls the AI brain (POST /api/assistant/chat) and consumes the SSE stream to completion.
 * Throws ApiClientError (with the server error code, e.g. NO_OPENROUTER_KEY) on HTTP or stream errors.
 */
export async function runAssistant(input: { content: string; action?: AssistantAction; conversationId?: string | null; projectId?: string | null; onDelta?: (text: string) => void; signal?: AbortSignal }): Promise<AssistantResult> {
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: input.content, action: input.action ?? 'chat', conversationId: input.conversationId ?? undefined, projectId: input.projectId ?? undefined }),
    cache: 'no-store',
    signal: input.signal,
  });
  if (!res.ok || !res.body) {
    let message = `Assistant failed (${res.status})`;
    let code = 'ERROR';
    try {
      const j = (await res.json()) as { error?: { code?: string; message?: string } };
      message = j.error?.message ?? message;
      code = j.error?.code ?? code;
    } catch {
      /* ignore */
    }
    throw new ApiClientError(res.status, code, message);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let conversationId = '';
  let messageId = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';
    for (const ev of events) {
      for (const line of ev.split('\n')) {
        if (!line.startsWith('data:')) continue;
        let payload: { type?: string; text?: string; message?: string; id?: string; conversationId?: string };
        try {
          payload = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        if (payload.type === 'delta' && payload.text) {
          content += payload.text;
          input.onDelta?.(payload.text);
        } else if (payload.type === 'error') {
          throw new Error(payload.message || 'The assistant failed to respond');
        } else if (payload.type === 'done') {
          messageId = payload.id ?? '';
          conversationId = payload.conversationId ?? '';
        }
      }
    }
  }
  return { content, conversationId, messageId };
}

/** Extracts a JSON object from assistant text that may contain prose + a fenced ```json block. */
export function parseBrief(text: string): CreativeBrief | null {
  const fenced = /```json\s*([\s\S]*?)```/i.exec(text) ?? /```\s*([\s\S]*?)```/.exec(text);
  const candidates = [fenced?.[1], text].filter((c): c is string => typeof c === 'string' && c.trim().length > 1);
  for (const c of candidates) {
    try {
      const v = JSON.parse(c.trim());
      if (v && typeof v === 'object') return v as CreativeBrief;
    } catch {
      /* try next */
    }
    const start = c.indexOf('{');
    const end = c.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(c.slice(start, end + 1)) as CreativeBrief;
      } catch {
        /* continue */
      }
    }
  }
  return null;
}

/** Strips fenced JSON blocks from the text (the brief card renders them instead). */
export function stripJsonBlocks(text: string): string {
  return text.replace(/```json\s*[\s\S]*?```/gi, '').replace(/```\s*[\s\S]*?```/g, '').trim();
}
