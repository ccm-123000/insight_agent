import { create } from "zustand";

import { ApiError, api, buildWebSocketUrl } from "@/lib/api";
import type { Attachment, ChatMessage, Conversation, WebSocketEvent } from "@/lib/types";

type ConnectionState = "idle" | "connecting" | "open" | "closed" | "error";

interface ChatState {
  conversations: Conversation[];
  activeId: number | null;
  messages: ChatMessage[];
  attachments: Attachment[];
  loading: boolean;
  sending: boolean;
  connection: ConnectionState;
  error: string | null;

  bootstrap: () => Promise<void>;
  selectConversation: (id: number) => Promise<void>;
  createConversation: (isDraft?: number) => Promise<Conversation | null>;
  renameConversation: (id: number, title: string) => Promise<void>;
  deleteConversation: (id: number) => Promise<void>;
  uploadAttachment: (file: File) => Promise<void>;
  removeAttachment: (path: string) => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  clearError: () => void;
}

// 当前长连接（单会话模式）
let socket: WebSocket | null = null;
let socketConversationId: number | null = null;

function closeSocket() {
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
  socketConversationId = null;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "登录状态已失效，请重新填写访问令牌";
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return String(error);
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeId: null,
  messages: [],
  attachments: [],
  loading: false,
  sending: false,
  connection: "idle",
  error: null,

  clearError: () => set({ error: null }),

  bootstrap: async () => {
    set({ loading: true, error: null });
    try {
      const conversations = await api.listConversations();
      set({ conversations, loading: false });
      if (conversations.length > 0) {
        await get().selectConversation(conversations[0].conversation_id);
      }
    } catch (error) {
      set({ loading: false, error: errorMessage(error) });
    }
  },

  selectConversation: async (id) => {
    if (get().activeId === id && get().messages.length > 0) return;
    closeSocket();
    set({
      activeId: id,
      messages: [],
      attachments: [],
      loading: true,
      connection: "idle",
      error: null,
    });
    try {
      const messages = await api.listMessages(id);
      set({ messages, loading: false });
    } catch (error) {
      set({ loading: false, error: errorMessage(error) });
    }
  },

  createConversation: async (isDraft = 0) => {
    try {
      const conversation = await api.createConversation(isDraft);
      set((state) => ({
        conversations: [conversation, ...state.conversations],
      }));
      await get().selectConversation(conversation.conversation_id);
      return conversation;
    } catch (error) {
      set({ error: errorMessage(error) });
      return null;
    }
  },

  renameConversation: async (id, title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    try {
      await api.updateConversation(id, trimmed);
      set((state) => ({
        conversations: state.conversations.map((item) =>
          item.conversation_id === id ? { ...item, title: trimmed } : item,
        ),
      }));
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  deleteConversation: async (id) => {
    try {
      await api.deleteConversations([id]);
      closeSocket();
      set((state) => {
        const conversations = state.conversations.filter(
          (item) => item.conversation_id !== id,
        );
        const isActive = state.activeId === id;
        return {
          conversations,
          activeId: isActive ? null : state.activeId,
          messages: isActive ? [] : state.messages,
          attachments: isActive ? [] : state.attachments,
        };
      });
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  uploadAttachment: async (file) => {
    let conversationId = get().activeId;
    if (conversationId === null) {
      // 附件先上传、消息后发送：先创建草稿会话承接文件
      const conversation = await get().createConversation(1);
      conversationId = conversation?.conversation_id ?? null;
    }
    if (conversationId === null) return;
    try {
      const attachment = await api.uploadAttachment(conversationId, file);
      set((state) => ({ attachments: [...state.attachments, attachment] }));
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  removeAttachment: async (path) => {
    const conversationId = get().activeId;
    if (conversationId === null) return;
    try {
      await api.deleteAttachment(conversationId, path);
      set((state) => ({
        attachments: state.attachments.filter((item) => item.path !== path),
      }));
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  },

  sendMessage: async (text) => {
    const content = text.trim();
    if (!content || get().sending) return;

    let conversationId = get().activeId;
    if (conversationId === null) {
      const conversation = await get().createConversation();
      conversationId = conversation?.conversation_id ?? null;
    }
    if (conversationId === null) return;

    const attachments = get().attachments;
    const userMessage: ChatMessage = {
      role: "user",
      parts: [{ type: "text", text: content }],
      attachments: attachments.length > 0 ? attachments : null,
    };

    // 本地先渲染用户消息
    set((state) => ({
      messages: [...state.messages, userMessage],
      attachments: [],
      sending: true,
      error: null,
    }));

    try {
      await ensureSocket(conversationId, set, get);
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        throw new Error("连接未就绪，请稍后重试");
      }
      socket.send(JSON.stringify({ message: userMessage }));
    } catch (error) {
      set({ sending: false, error: errorMessage(error) });
    }
  },
}));

async function ensureSocket(
  conversationId: number,
  set: (partial: Partial<ChatState>) => void,
  get: () => ChatState,
) {
  if (
    socket &&
    socketConversationId === conversationId &&
    socket.readyState === WebSocket.OPEN
  ) {
    return;
  }

  closeSocket();
  set({ connection: "connecting" });

  const { websocket_token } = await api.createWebSocketToken();
  const url = buildWebSocketUrl(conversationId, websocket_token);

  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(url);
    socket = ws;
    socketConversationId = conversationId;

    const timer = window.setTimeout(() => {
      reject(new Error("建立实时连接超时"));
      ws.close();
    }, 10000);

    ws.onopen = () => {
      window.clearTimeout(timer);
      set({ connection: "open", error: null });
      resolve();
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as WebSocketEvent;
        if (data.type === "error") {
          set({ sending: false, error: data.content });
          return;
        }
        if (data.type === "message") {
          // 只有模型给出最终回答（非 tool_calls）时，本轮才结束
          const finished =
            data.message.role === "assistant" &&
            data.message.finish_reason !== "tool_calls";
          set({
            messages: [...get().messages, data.message],
            sending: finished ? false : get().sending,
          });
        }
      } catch {
        /* 忽略无法解析的消息 */
      }
    };

    ws.onerror = () => {
      window.clearTimeout(timer);
      set({ connection: "error", sending: false });
      reject(new Error("实时连接异常"));
    };

    ws.onclose = (event) => {
      window.clearTimeout(timer);
      if (socket === ws) socket = null;
      set({ connection: "closed", sending: false });
      if (event.code === 4401) {
        set({ error: "实时连接鉴权失败，请刷新页面重试" });
      } else if (event.code === 4404) {
        set({ error: "会话不存在或无权访问" });
      }
      resolve();
    };
  });
}
