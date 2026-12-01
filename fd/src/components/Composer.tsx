import { ArrowUp, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useChatStore } from "@/stores/chat";

const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.json,.png,.jpg,.jpeg,.webp";

export function Composer() {
  const [value, setValue] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const sending = useChatStore((state) => state.sending);
  const attachments = useChatStore((state) => state.attachments);
  const uploadAttachment = useChatStore((state) => state.uploadAttachment);
  const removeAttachment = useChatStore((state) => state.removeAttachment);
  const sendMessage = useChatStore((state) => state.sendMessage);

  const submit = () => {
    if (!value.trim() || sending) return;
    void sendMessage(value);
    setValue("");
  };

  return (
    <div className="border-t border-border bg-background/80 px-4 py-4 backdrop-blur">
      <div className="mx-auto max-w-3xl">
        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((attachment) => (
              <span
                key={attachment.path}
                className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs"
              >
                <Paperclip className="h-3 w-3 text-primary" />
                <span className="max-w-[14rem] truncate">
                  {attachment.raw_name}
                </span>
                <button
                  type="button"
                  className="rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  onClick={() => void removeAttachment(attachment.path)}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm focus-within:ring-2 focus-within:ring-ring/40">
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadAttachment(file);
              event.target.value = "";
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0 text-muted-foreground"
            onClick={() => fileRef.current?.click()}
            title="上传附件"
          >
            <Paperclip className="h-4 w-4" />
          </Button>

          <Textarea
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder="描述你的分析问题，例如：为什么 3 月华北地区销售额下滑？"
            className="max-h-40 min-h-[44px] flex-1 border-0 bg-transparent px-2 py-2.5 shadow-none focus-visible:ring-0"
            rows={1}
          />

          <Button
            size="icon"
            className="h-10 w-10 shrink-0 rounded-xl"
            disabled={!value.trim() || sending}
            onClick={submit}
            title="发送"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
        </div>

        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          Enter 发送 · Shift + Enter 换行 · 分析结果文件可在消息中直接下载
        </p>
      </div>
    </div>
  );
}
