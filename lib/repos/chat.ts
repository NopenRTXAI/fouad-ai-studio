import { getDb } from '../db';
import { newId } from '../ids';
import { parseJson } from '../util';
import type { ChatMessage, Conversation } from '../types';

const toConv = (r: any): Conversation => ({ id: r.id, userId: r.user_id, title: r.title, projectId: r.project_id, createdAt: r.created_at, updatedAt: r.updated_at });
const toMsg = (r: any): ChatMessage => ({ id: r.id, conversationId: r.conversation_id, role: r.role, content: r.content, meta: parseJson<Record<string, unknown>>(r.meta, {}), createdAt: r.created_at });

export function listConversations(userId: string): Conversation[] {
  return (getDb().prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50').all(userId) as any[]).map(toConv);
}

export const getConversationRow = (id: string) => getDb().prepare('SELECT * FROM conversations WHERE id = ?').get(id) as any | undefined;
export const getConversation = (id: string, userId: string): Conversation | null => {
  const r = getDb().prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(id, userId) as any | undefined;
  return r ? toConv(r) : null;
};

export function createConversation(userId: string, title = 'New conversation', projectId: string | null = null): Conversation {
  const id = newId('cnv');
  const now = Date.now();
  getDb().prepare('INSERT INTO conversations (id, user_id, title, project_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, userId, title, projectId, now, now);
  return toConv(getConversationRow(id));
}

export function renameConversation(id: string, title: string): void {
  getDb().prepare('UPDATE conversations SET title = ? WHERE id = ?').run(title.slice(0, 80), id);
}

export function deleteConversation(id: string, userId: string): boolean {
  const res = getDb().prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(id, userId);
  return Number(res.changes) > 0;
}

export function listMessages(conversationId: string, limit = 200): ChatMessage[] {
  return (getDb().prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT ?').all(conversationId, limit) as any[]).map(toMsg);
}

export function insertMessage(conversationId: string, role: 'user' | 'assistant', content: string, meta: Record<string, unknown> = {}): ChatMessage {
  const id = newId('msg');
  const now = Date.now();
  getDb().prepare('INSERT INTO messages (id, conversation_id, role, content, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, conversationId, role, content, JSON.stringify(meta), now);
  getDb().prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, conversationId);
  return toMsg(getDb().prepare('SELECT * FROM messages WHERE id = ?').get(id));
}

export function clearMessages(conversationId: string): void {
  getDb().prepare('DELETE FROM messages WHERE conversation_id = ?').run(conversationId);
}
