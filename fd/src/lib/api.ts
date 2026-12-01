import type {
  Attachment,
  Conversation,
  ConversationListResponse,
  MessageListResponse,
  UploadAttachmentResponse,
  WebSocketTokenResponse,
} from "./types";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";
const TOKEN_KEY = "insight_access_token";

export function getAccessToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? "";
}

export function setAccessToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearAccessToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (!response.ok) {
    let detail = response.statusText;
    try {
      const data = await response.json();
      detail = data.detail ?? data.message ?? detail;
    } catch {
      /* 忽略非 JSON 响应 */
    }
    if (response.status === 401) clearAccessToken();
    throw new ApiError(response.status, String(detail));
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  listConversations: () =>
    request<ConversationListResponse>("/api/chat/ls").then(
      (data) => data.conversations as Conversation[],
    ),

  createConversation: (isDraft = 0) =>
    request<Conversation>("/api/chat/create", {
      method: "POST",
      body: JSON.stringify({ is_draft: isDraft }),
    }),

  updateConversation: (conversationId: number, title: string) =>
    request<void>("/api/chat/update", {
      method: "POST",
      body: JSON.stringify({ conversation_id: conversationId, title }),
    }),

  deleteConversations: (conversationIds: number[]) =>
    request<void>("/api/chat/delete", {
      method: "POST",
      body: JSON.stringify({ conversation_ids: conversationIds }),
    }),

  listMessages: (conversationId: number) =>
    request<MessageListResponse>(`/api/chat/ls/${conversationId}`).then(
      (data) => data.messages,
    ),

  uploadAttachment: (conversationId: number, file: File) => {
    const form = new FormData();
    form.append("conversation_id", String(conversationId));
    form.append("file", file);
    return request<UploadAttachmentResponse>("/api/chat/attachment/upload", {
      method: "POST",
      body: form,
    }).then((data) => data.attachment as Attachment);
  },

  deleteAttachment: (conversationId: number, path: string) =>
    request<void>("/api/chat/attachment/delete", {
      method: "POST",
      body: JSON.stringify({ conversation_id: conversationId, path }),
    }),

  createWebSocketToken: () =>
    request<WebSocketTokenResponse>("/api/chat/ws-token", { method: "POST" }),

  attachmentUrl: (conversationId: number, path: string) =>
    `${API_BASE}/api/chat/attachment/get?conversation_id=${conversationId}&path=${encodeURIComponent(
      path,
    )}`,
};

export function buildWebSocketUrl(
  conversationId: number,
  websocketToken: string,
): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const base = API_BASE
    ? API_BASE.replace(/^https?:\/\//, "").replace(/^\/\//, "")
    : window.location.host;
  return `${protocol}//${base}/api/chat/ws/chat?conversation_id=${conversationId}&websocket_token=${encodeURIComponent(
    websocketToken,
  )}`;
}

/** 附件下载需要带鉴权头，因此通过 fetch 取 blob 再触发下载 */
export async function downloadAttachment(conversationId: number, path: string) {
  const token = getAccessToken();
  const response = await fetch(api.attachmentUrl(conversationId, path), {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) throw new ApiError(response.status, "附件下载失败");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = path.split("/").pop() ?? "attachment";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
