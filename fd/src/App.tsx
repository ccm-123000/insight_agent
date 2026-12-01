import { AlertCircle, ArrowRight, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Composer } from "@/components/Composer";
import { MessageBubble, PendingBubble } from "@/components/MessageBubble";
import { Sidebar } from "@/components/Sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { api, clearAccessToken, getAccessToken, setAccessToken } from "@/lib/api";
import { useChatStore } from "@/stores/chat";

const SUGGESTIONS = [
  "统计 2025 年各地区销售总额，并找出增长最快与下滑最严重的地区",
  "为什么 3 月华北地区销售额下滑？请拆解渠道、商品与用户结构",
  "复盘上月促销活动，分析流量、转化率与客单价的变化来源",
  "输出一份各区域销量 Top3 商品的归因分析报告",
];

function LoginScreen({ onSuccess }: { onSuccess: () => void }) {
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const value = token.trim();
    if (!value) {
      setError("请填写访问令牌");
      return;
    }
    setLoading(true);
    setError(null);
    setAccessToken(value);
    try {
      await api.listConversations();
      onSuccess();
    } catch (err) {
      clearAccessToken();
      setError(
        err instanceof Error ? err.message : "令牌校验失败，请确认后重试",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden px-6 py-12">
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-16 h-80 w-80 rounded-full bg-sky-200/40 blur-3xl" />

      <div className="relative w-full max-w-md">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Insight Agent</h1>
            <p className="text-xs text-muted-foreground">
              面向归因分析的智能体工作台
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-xl shadow-slate-200/50">
          <h2 className="text-lg font-semibold">登录工作台</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            填写认证服务签发的访问令牌，验证通过后进入分析会话。
          </p>

          <div className="mt-5 space-y-3">
            <Input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && void submit()}
              placeholder="Access Token"
              className="h-11"
            />
            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <Button
              className="h-11 w-full gap-2"
              disabled={loading}
              onClick={() => void submit()}
            >
              {loading ? "校验中..." : "进入工作台"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>

          <p className="mt-4 text-[11px] leading-5 text-muted-foreground">
            令牌仅保存在本地浏览器，所有请求通过 <code>/auth-api</code>{" "}
            代理交由认证服务校验。
          </p>
        </div>
      </div>
    </div>
  );
}

function ChatScreen({ onLogout }: { onLogout: () => void }) {
  const conversations = useChatStore((state) => state.conversations);
  const activeId = useChatStore((state) => state.activeId);
  const messages = useChatStore((state) => state.messages);
  const sending = useChatStore((state) => state.sending);
  const connection = useChatStore((state) => state.connection);
  const loading = useChatStore((state) => state.loading);
  const error = useChatStore((state) => state.error);
  const clearError = useChatStore((state) => state.clearError);
  const bootstrap = useChatStore((state) => state.bootstrap);
  const createConversation = useChatStore((state) => state.createConversation);
  const sendMessage = useChatStore((state) => state.sendMessage);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const activeTitle = useMemo(
    () =>
      conversations.find((item) => item.conversation_id === activeId)?.title ??
      "新的分析",
    [conversations, activeId],
  );

  const statusText =
    connection === "open"
      ? "实时连接已建立"
      : connection === "connecting"
        ? "正在连接..."
        : connection === "error"
          ? "连接异常"
          : "待命";

  return (
    <div className="flex h-full">
      <Sidebar onLogout={onLogout} />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-background/80 px-6 backdrop-blur">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{activeTitle}</h2>
            <p className="text-[11px] text-muted-foreground">
              {statusText} · 数据经 db_query 查询后在工作区完成分析
            </p>
          </div>
          <span className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11px] text-muted-foreground">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connection === "open"
                  ? "bg-emerald-500"
                  : connection === "connecting"
                    ? "bg-amber-500"
                    : "bg-slate-300"
              }`}
            />
            Agent 在线
          </span>
        </header>

        {error && (
          <div className="flex items-center gap-2 border-b border-destructive/20 bg-destructive/5 px-6 py-2 text-xs text-destructive">
            <AlertCircle className="h-3.5 w-3.5" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={clearError}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <ScrollArea className="thin-scrollbar flex-1">
          <div className="mx-auto w-full max-w-3xl px-6 py-6">
            {loading && messages.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                正在加载会话...
              </p>
            )}

            {!loading && messages.length === 0 && (
              <div className="flex flex-col items-center py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h3 className="mt-4 text-lg font-semibold">
                  从一个业务问题开始
                </h3>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  描述你要诊断的指标异常、活动复盘或经营问题，Agent 会先查数，再做多维度归因并输出报告。
                </p>

                <div className="mt-6 grid w-full gap-2 text-left">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm transition-colors hover:border-primary/40 hover:bg-accent/40"
                      onClick={() => {
                        void (async () => {
                          if (activeId === null) {
                            await createConversation();
                          }
                          await sendMessage(suggestion);
                        })();
                      }}
                    >
                      <span className="text-foreground/85">{suggestion}</span>
                      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-5">
              {messages.map((message, index) => (
                <MessageBubble
                  key={`${message.context_seq ?? index}-${message.role}`}
                  message={message}
                  conversationId={activeId ?? 0}
                />
              ))}
              {sending && <PendingBubble />}
            </div>
          </div>
        </ScrollArea>

        <Composer />
      </main>
    </div>
  );
}

export default function App() {
  const [authed, setAuthed] = useState<boolean>(() => Boolean(getAccessToken()));

  if (!authed) {
    return (
      <div className="h-full">
        <LoginScreen onSuccess={() => setAuthed(true)} />
      </div>
    );
  }

  return (
    <div className="h-full">
      <ChatScreen
        onLogout={() => {
          clearAccessToken();
          setAuthed(false);
          window.location.reload();
        }}
      />
    </div>
  );
}
