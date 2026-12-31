import { ASSISTANT_ACTIONS, buildSystem, titleFrom, type AssistantAction } from '@/lib/assistant';
import { requireUser } from '@/lib/auth';
import { ApiError, h, readJson } from '@/lib/http';
import { getOpenRouterConfig, streamChat } from '@/lib/openrouter';
import { createConversation, getConversation, insertMessage, listMessages, renameConversation } from '@/lib/repos/chat';
import type { CreativeBrief } from '@/lib/assistant';
import { extractJson, vOneOf, vRecord, vStr } from '@/lib/util';

/**
 * POST /api/assistant/chat — Server-Sent Events stream from the AI brain.
 * body: { content, action?, conversationId?, projectId? }
 * events: data: {"type":"delta","text"} … {"type":"done","id","conversationId","model"} | {"type":"error","message"}
 */
export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const content = vStr(body.content, { name: 'content', max: 8000, required: true });
  const action = vOneOf<AssistantAction>(body.action, ASSISTANT_ACTIONS, 'action', 'chat');
  const cfg = getOpenRouterConfig(user.id);
  const apiKey = cfg.apiKey;
  if (!apiKey) throw new ApiError(400, 'OpenRouter API key is not configured. Add it on the API Settings page to use the AI assistant.', 'NO_OPENROUTER_KEY');

  let conversation = body.conversationId ? getConversation(vStr(body.conversationId, { name: 'conversationId', max: 60 }), user.id) : null;
  if (body.conversationId && !conversation) throw new ApiError(404, 'Conversation not found', 'NOT_FOUND');
  if (!conversation) {
    const projectId = typeof body.projectId === 'string' && body.projectId ? vStr(body.projectId, { name: 'projectId', max: 60 }) : null;
    conversation = createConversation(user.id, titleFrom(content), projectId);
  }
  const conv = conversation;
  insertMessage(conv.id, 'user', content, { action });
  const history = listMessages(conv.id, 40)
    .filter((m) => m.role !== 'system')
    .slice(-14)
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  const isFirstExchange = history.length <= 1;

  const encoder = new TextEncoder();
  const send = (c: ReadableStreamDefaultController<Uint8Array>, payload: unknown) => c.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let full = '';
      try {
        const { model } = await streamChat({
          apiKey,
          baseUrl: cfg.baseUrl,
          model: cfg.model,
          fallbacks: cfg.fallbacks,
          messages: [{ role: 'system', content: buildSystem(action, user.prefs.lang ?? 'en') }, ...history],
          signal: req.signal,
          onDelta: (d) => {
            full += d;
            send(controller, { type: 'delta', text: d });
          },
        });
        if (!full.trim()) throw new ApiError(502, 'The model returned an empty response', 'UPSTREAM_EMPTY');
        const answeredBy = model ?? cfg.model;
        const saved = insertMessage(conv.id, 'assistant', full, { action, model: answeredBy, requested: cfg.model });
        if (action === 'chat' && isFirstExchange) {
          const brief = extractJson(full) as CreativeBrief | null;
          if (brief && typeof brief === 'object' && typeof brief.title === 'string') renameConversation(conv.id, brief.title.slice(0, 80));
        }
        send(controller, { type: 'done', id: saved.id, conversationId: conv.id, model: answeredBy, requested: cfg.model });
      } catch (e) {
        const message = e instanceof Error ? e.message : 'The assistant failed to respond';
        if (!(e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError'))) console.error('[assistant]', message);
        try {
          send(controller, { type: 'error', message, conversationId: conv.id });
        } catch {
          /* client disconnected */
        }
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  });
});
