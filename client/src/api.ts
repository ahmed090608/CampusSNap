const BASE = '';

export interface University { id: number; name: string; city: string; country?: string }
export interface User {
  id: number; username: string; displayName: string;
  universityId: number; universityName?: string; universityCountry?: string;
}
export interface UniSuggestion { name: string; country: string }
export interface Post {
  id: number; imageUrl: string; thumbnailUrl: string | null; caption: string;
  filter: string; textOverlay: string;
  overlayStyle: { x?: number; y?: number; sizePct?: number; color?: string };
  createdAt: string; expiresAt: string;
  mediaType: 'image' | 'video';
  likeCount: number; likedByMe: boolean;
  author: { id: number; username: string; displayName: string };
  university: { id: number; name: string };
}

function token(): string | null { return localStorage.getItem('cs_token'); }

async function req<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(BASE + path, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any).error || `Error ${res.status}`);
  return data as T;
}

export interface Comment {
  id: number; text: string; createdAt: string;
  author: { id: number; username: string; displayName: string };
}
export interface ChatSummary {
  id: number;
  members: { id: number; username: string; displayName: string }[];
  other: { id: number; username: string; displayName: string } | null;
  lastMessage: { text: string; hasImage: boolean; fromMe: boolean; at: string } | null;
  createdAt: string;
}
export interface Message {
  id: number; text: string; createdAt: string; mine: boolean;
  imageUrl: string | null;
  sender: { id: number; username: string; displayName: string };
}

export interface Notification {
  id: number; type: 'comment' | 'message' | 'post' | string; text: string;
  read: boolean; createdAt: string;
  actor: { id: number; displayName: string };
  postId: number | null; chatId: number | null;
}

export const api = {
  universities: () => req<University[]>('/api/universities'),
  uniSearch: (q: string) =>
    req<{ results: UniSuggestion[] }>(`/api/university-search?q=${encodeURIComponent(q)}`),
  signup: (b: { username: string; displayName: string; password: string; universityId?: number; uniName?: string; uniCountry?: string }) =>
    req<{ token: string; user: User }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(b) }),
  login: (b: { username: string; password: string }) =>
    req<{ token: string; user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify(b) }),
  me: () => req<{ user: User | null }>('/api/me'),
  feed: (scope: 'own' | 'other' | 'all', before = 0, limit = 30) =>
    req<{ posts: Post[]; scope: string }>(`/api/feed?scope=${scope}&limit=${limit}${before ? `&before=${before}` : ''}`),
  createPost: (image: Blob, fields: Record<string, string>, filename = 'photo.jpg', thumb?: Blob) => {
    const fd = new FormData();
    fd.append('image', image, filename);
    for (const k in fields) fd.append(k, fields[k]);
    if (thumb) fd.append('thumb', thumb, 'thumb.jpg');
    return req<{ post: Post }>('/api/posts', { method: 'POST', body: fd });
  },
  deletePost: (id: number) => req<{ ok: boolean }>(`/api/posts/${id}`, { method: 'DELETE' }),
  updatePost: (id: number, fields: { caption?: string; textOverlay?: string; filter?: string; overlayStyle?: string }) =>
    req<{ post: Post }>(`/api/posts/${id}`, { method: 'PATCH', body: JSON.stringify(fields) }),
  reportPost: (id: number, reason?: string) =>
    req<{ ok: boolean; reports: number; removed: boolean }>(`/api/posts/${id}/report`, { method: 'POST', body: JSON.stringify({ reason }) }),
  likePost: (id: number) =>
    req<{ liked: boolean; likeCount: number }>(`/api/posts/${id}/like`, { method: 'POST' }),
  post: (id: number) => req<{ post: Post }>(`/api/posts/${id}`),
  comments: (id: number) => req<{ comments: Comment[] }>(`/api/posts/${id}/comments`),
  addComment: (id: number, text: string) =>
    req<{ comment: Comment }>(`/api/posts/${id}/comments`, { method: 'POST', body: JSON.stringify({ text }) }),
  search: (q: string) => req<{ people: { id: number; username: string; displayName: string; universityName: string }[]; posts: Post[] }>(`/api/search?q=${encodeURIComponent(q)}`),
  user: (id: number) => req<{ user: { id: number; username: string; displayName: string; universityId: number; universityName: string; universityCountry?: string } }>(`/api/users/${id}`),
  userPosts: (id: number) => req<{ posts: Post[] }>(`/api/users/${id}/posts`),
  updateMe: (displayName: string) => req<{ ok: boolean; displayName: string }>('/api/me', { method: 'PATCH', body: JSON.stringify({ displayName }) }),
  deleteMe: () => req<{ ok: boolean }>('/api/me', { method: 'DELETE' }),
  chats: () => req<{ chats: ChatSummary[] }>('/api/chats'),
  openChat: (userId: number) => req<{ chat: ChatSummary }>('/api/chats', { method: 'POST', body: JSON.stringify({ userId }) }),
  messages: (chatId: number) => req<{ messages: Message[] }>(`/api/chats/${chatId}/messages`),
  sendMessage: (chatId: number, text: string) =>
    req<{ message: Message }>(`/api/chats/${chatId}/messages`, { method: 'POST', body: JSON.stringify({ text }) }),
  sendPhoto: (chatId: number, image: Blob, text = '') => {
    const fd = new FormData();
    fd.append('image', image, 'photo.jpg');
    if (text) fd.append('text', text);
    return req<{ message: Message }>(`/api/chats/${chatId}/messages`, { method: 'POST', body: fd });
  },
  notifications: () => req<{ unread: number; notifications: Notification[] }>('/api/notifications'),
  readNotifications: (id?: number) =>
    req<{ ok: boolean }>('/api/notifications/read', { method: 'POST', body: JSON.stringify(id ? { id } : {}) }),
};

export function hoursLeft(expiresAt: string): number {
  const ms = new Date(expiresAt.replace(' ', 'T') + 'Z').getTime() - Date.now();
  return Math.max(0, ms / 3600000);
}
