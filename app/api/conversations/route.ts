import { requireUser } from '@/lib/auth';
import { h, json, readJson } from '@/lib/http';
import { createConversation, listConversations } from '@/lib/repos/chat';
import { vRecord, vStr } from '@/lib/util';

export const GET = h(async () => {
  const user = await requireUser();
  return json({ conversations: listConversations(user.id) });
});

export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const projectId = typeof body.projectId === 'string' && body.projectId ? vStr(body.projectId, { name: 'projectId', max: 60 }) : null;
  return json({ conversation: createConversation(user.id, vStr(body.title, { name: 'title', max: 80, default: 'New conversation' }), projectId) }, { status: 201 });
});
