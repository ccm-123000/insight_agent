import {
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useChatStore } from "@/stores/chat";
import { cn, formatTime } from "@/lib/utils";

export function Sidebar({ onLogout }: { onLogout: () => void }) {
  const conversations = useChatStore((state) => state.conversations);
  const activeId = useChatStore((state) => state.activeId);
  const selectConversation = useChatStore((state) => state.selectConversation);
  const createConversation = useChatStore((state) => state.createConversation);
  const renameConversation = useChatStore((state) => state.renameConversation);
  const deleteConversation = useChatStore((state) => state.deleteConversation);

  const [renameTarget, setRenameTarget] = useState<{
    id: number;
    title: string;
  } | null>(null);
  const [renameValue, setRenameValue] = useState("");

  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-border bg-card">
      <div className="flex items-center gap-2 px-4 pb-2 pt-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold">Insight Agent</div>
          <div className="text-[11px] text-muted-foreground">归因分析工作台</div>
        </div>
      </div>

      <div className="px-3 py-3">
        <Button
          className="w-full justify-start gap-2"
          onClick={() => void createConversation()}
        >
          <Plus className="h-4 w-4" />
          新建分析
        </Button>
      </div>

      <div className="px-4 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        历史会话
      </div>

      <ScrollArea className="flex-1 px-2">
        <div className="space-y-1 pb-3">
          {conversations.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              暂无会话，点击「新建分析」开始
            </p>
          )}
          {conversations.map((conversation) => (
            <div
              key={conversation.conversation_id}
              className={cn(
                "group flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-sm transition-colors",
                activeId === conversation.conversation_id
                  ? "bg-accent text-accent-foreground"
                  : "text-foreground/80 hover:bg-muted",
              )}
              onClick={() => void selectConversation(conversation.conversation_id)}
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{conversation.title}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {formatTime(conversation.update_at)}
                </div>
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-card group-hover:opacity-100 data-[state=open]:opacity-100"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={(event) => {
                      event.stopPropagation();
                      setRenameTarget({
                        id: conversation.conversation_id,
                        title: conversation.title,
                      });
                      setRenameValue(conversation.title);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    重命名
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={(event) => {
                      event.stopPropagation();
                      void deleteConversation(conversation.conversation_id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除会话
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
        </div>
      </ScrollArea>

      <div className="border-t border-border px-4 py-3">
        <button
          type="button"
          onClick={onLogout}
          className="text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          退出当前账号
        </button>
      </div>

      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => !open && setRenameTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>重命名会话</DialogTitle>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            placeholder="输入新的会话标题"
            onKeyDown={(event) => {
              if (event.key === "Enter" && renameTarget) {
                void renameConversation(renameTarget.id, renameValue);
                setRenameTarget(null);
              }
            }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>
              取消
            </Button>
            <Button
              onClick={() => {
                if (renameTarget) {
                  void renameConversation(renameTarget.id, renameValue);
                  setRenameTarget(null);
                }
              }}
            >
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
