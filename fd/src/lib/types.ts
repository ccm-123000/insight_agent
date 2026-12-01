export type MessageRole = "user" | "assistant" | "tool" | "system";

export interface TextContent {
  type: "text";
  text: string;
}

export interface ImageContent {
  type: "image_url";
  image_url: string;
}

export interface ToolCallPart {
  type: "tool_call";
  tool_call_id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResultPart {
  type: "tool_result";
  tool_call_id: string;
  name: string;
  content: string;
}

export type MessagePart =
  | TextContent
  | ImageContent
  | ToolCallPart
  | ToolResultPart;

export interface Attachment {
  raw_name: string;
  path: string;
}

export interface ChatMessage {
  message_id?: number | null;
  context_seq?: number | null;
  role: MessageRole;
  parts: MessagePart[];
  attachments?: Attachment[] | null;
  finish_reason?: "stop" | "tool_calls" | null;
  timestamp?: string | null;
}

export interface Conversation {
  conversation_id: number;
  title: string;
  update_at: string;
}

export interface ConversationListResponse {
  conversations: Conversation[];
}

export interface MessageListResponse {
  messages: ChatMessage[];
}

export interface UploadAttachmentResponse {
  attachment: Attachment;
}

export interface WebSocketTokenResponse {
  websocket_token: string;
  expires_in: number;
}

export interface WebSocketMessageEvent {
  type: "message";
  message: ChatMessage;
}

export interface WebSocketErrorEvent {
  type: "error";
  content: string;
}

export type WebSocketEvent = WebSocketMessageEvent | WebSocketErrorEvent;
