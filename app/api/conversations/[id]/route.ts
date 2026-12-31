import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson, readParam } from '@/lib/http';
import { deleteConversation, getConversation, listMessages, renameConversation } from '@/lib/repos/chat';
import { vRecord, vStr } from '@/lib/util';

export const GET = h(async (_req, ctx) => {
  const user = await requireUser();
  const conversation = getConversation(await readParam(ctx, 'id'), user.id);
  if (!conversation) throw new ApiError(404, 'Conversation not found', 'NOT_FOUND');
  return json({ conversation, messages: listMessages(conversation.id, 300) });
});

export const PATCH = h(async (req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  if (!getConversation(id, user.id)) throw new ApiError(404, 'Conversation not found', 'NOT_FOUND');
  const body = vRecord(await readJson(req), 'body');
  const title = vStr(body.title, { name: 'title', max: 80, required: true });
  renameConversation(id, title);
  return json({ conversation: getConversation(id, user.id) });
});

export const DELETE = h(async (_req, ctx) => {
  const user = await requireUser();
  if (!deleteConversation(await readParam(ctx, 'id'), user.id)) throw new ApiError(404, 'Conversation not found', 'NOT_FOUND');
  return new Response(null, { status: 204 });
});
