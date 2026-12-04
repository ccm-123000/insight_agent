import { Download, FileText } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { Button } from "@/components/ui/button";
import { api, downloadAttachment } from "@/lib/api";
import type { Attachment, ChatMessage, MessagePart } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";

interface Props {
  message: ChatMessage;
  conversationId: number;
}

function PartView({ part }: { part: MessagePart }) {
  if (part.type === "text") {
    if (!part.text.trim()) return null;
    return (
      <div className="md-body">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{part.text}</ReactMarkdown>
      </div>
    );
  }

  if (part.type === "image_url") {
    return (
      <img
        src={part.image_url}
        alt="附件图片"
        className="max-h-72 rounded-lg border border-border object-contain"
      />
    );
  }

  if (part.type === "tool_call") {
    return (
      <details className="group rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none font-medium text-foreground/80">
          调用工具 · {part.name}
        </summary>
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all text-[12px] leading-5">
          {JSON.stringify(part.args, null, 2)}
        </pre>
      </details>
    );
  }

  return (
    <details className="group rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none font-medium text-foreground/80">
        工具结果 · {part.name}
      </summary>
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all text-[12px] leading-5">
        {part.content}
      </pre>
    </details>
  );
}

function AttachmentList({
  attachments,
  conversationId,
}: {
  attachments: Attachment[];
  conversationId: number;
}) {
  if (attachments.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {attachments.map((attachment) => (
        <button
          key={attachment.path}
          type="button"
          onClick={() => void downloadAttachment(conversationId, attachment.path)}
          className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
        >
          <FileText className="h-4 w-4 text-primary" />
          <span className="max-w-[12rem] truncate">{attachment.raw_name}</span>
          <Download className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}

export function MessageBubble({ message, conversationId }: Props) {
  const isUser = message.role === "user";
  const isTool = message.role === "tool";

  const attachments: Attachment[] = message.attachments ?? [];

  if (isTool) {
    return (
      <div className="animate-fade-up pl-11">
        <div className="space-y-2">
          {message.parts.map((part, index) => (
            <PartView key={index} part={part} />
          ))}
        </div>
        {/* return_file 工具产出的文件挂在这类消息上，必须给出下载入口 */}
        <AttachmentList
          attachments={attachments}
          conversationId={conversationId}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex animate-fade-up gap-3",
        isUser ? "flex-row-reverse" : "flex-row",
      )}
    >
      <div
        className={cn(
          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
          isUser
            ? "bg-primary text-primary-foreground"
            : "border border-border bg-card text-foreground",
        )}
      >
        {isUser ? "我" : "AI"}
      </div>

      <div className={cn("min-w-0 max-w-[78%]", isUser && "items-end")}>
        <div
          className={cn(
            "rounded-2xl px-4 py-3 shadow-sm",
            isUser
              ? "rounded-tr-sm bg-primary text-primary-foreground"
              : "rounded-tl-sm border border-border bg-card",
          )}
        >
          <div className={cn("space-y-2", isUser && "md-body")}>
            {message.parts.map((part, index) => (
              <PartView key={index} part={part} />
            ))}
          </div>

          <AttachmentList
            attachments={attachments}
            conversationId={conversationId}
          />
        </div>

        <div
          className={cn(
            "mt-1 text-[11px] text-muted-foreground",
            isUser ? "text-right" : "text-left",
          )}
        >
          {formatTime(message.timestamp)}
        </div>
      </div>
    </div>
  );
}

export function PendingBubble() {
  return (
    <div className="flex animate-fade-up gap-3">
      <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-xs font-semibold">
        AI
      </div>
      <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-border bg-card px-4 py-4 shadow-sm">
        <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-primary [animation-delay:0ms]" />
        <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-primary [animation-delay:160ms]" />
        <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-primary [animation-delay:320ms]" />
      </div>
    </div>
  );
}
