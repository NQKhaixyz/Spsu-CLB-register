"use client";

import { ArrowDown, ChevronDown, LoaderCircle, MessageCircle, Mic, MicOff, Send, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  GAME_CHAT_MAX_LENGTH,
  GAME_CHAT_QUICK_REACTIONS,
  findGameChatMentions,
  gameChatMentionAtCaret,
  gameChatMentionOptions,
  type GameChatMentionOption,
  type GameChatMessage,
} from "../lib/game-chat";
import type { Member } from "../lib/club";
import { MYSTERY_BOX_GAME_TITLE, WHEEL_GAME_TITLE } from "../lib/games-availability";
import { useGameSound } from "./game-sound";
import { GameVoicePanel, useGameVoice } from "./game-voice";
import { MemberName } from "./member-identity";
import { Avatar } from "./ui";

const chatEndpoint = "/api/games/chat";
const presenceEndpoint = chatEndpoint + "/presence";
const presenceIntervalMs = 30_000;
const timeFormatter = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Ho_Chi_Minh",
});

type OnlineMember = Pick<Member, "id" | "name" | "avatarId">;
type ChatApiResponse = {
  messages?: GameChatMessage[];
  onlineMembers?: OnlineMember[];
  unreadCount?: number;
  readThrough?: number;
  revision: number;
  error?: string;
};

const gameBadgeMeta: Record<string, { label: string; tone: string }> = {
  games: { label: "Sảnh", tone: "cream" },
  "nhip-pho": { label: "Phố Mèo", tone: "peach" },
  "co-ca-ngua": { label: "Cá Ngựa", tone: "pink" },
  "tien-len": { label: "Tiến Lên", tone: "mint" },
  baccarat: { label: "Baccarat", tone: "sky" },
  blackjack: { label: "Xì Dách", tone: "amber" },
  "mystery-box": { label: MYSTERY_BOX_GAME_TITLE, tone: "lavender" },
  "meo-no": { label: "Mèo Nổ", tone: "peach" },
  "dau-thu": { label: "Đấu thú", tone: "amber" },
  "meo-xi-khoi": { label: "Mèo Xì Khói", tone: "peach" },
  xo: { label: "Cờ XO", tone: "wood" },
  "co-vua": { label: "Cờ vua", tone: "wood" },
  coinflip: { label: "Tung Xu", tone: "gold" },
  wheel: { label: WHEEL_GAME_TITLE, tone: "rainbow" },
  plinko: { label: "Plinko", tone: "gold" },
  off: { label: "Trò chơi off", tone: "mint" },
};

function normalizeGameSlug(tab?: string): string {
  return tab && Object.hasOwn(gameBadgeMeta, tab) ? tab : "games";
}

function formatChatTime(at: number): string {
  try {
    return timeFormatter.format(at);
  } catch {
    return "";
  }
}

function ChatMessageText({ message }: { message: GameChatMessage }) {
  let offset = 0;
  const mentions = message.mentions?.map(({ start, end, name }) => {
    const before = message.text.slice(offset, start);
    offset = end;
    return <Fragment key={start}>{before}<mark className="gc-mention">{name ? "@" + name : message.text.slice(start, end)}</mark></Fragment>;
  });
  return <p className="gc-text">{mentions}{message.text.slice(offset)}</p>;
}

export default function GameChat({
  memberId,
  members,
  currentGame,
}: {
  memberId: string;
  members: readonly Pick<Member, "id" | "name" | "studentId" | "active">[];
  currentGame?: string;
}) {
  const { enabled: soundEnabled, play: playSound, unlock: unlockSound } = useGameSound();
  const voice = useGameVoice();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<GameChatMessage[]>([]);
  const [onlineMembers, setOnlineMembers] = useState<OnlineMember[]>();
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [mentionDraft, setMentionDraft] = useState<ReturnType<typeof gameChatMentionAtCaret>>();
  const [mentionIndex, setMentionIndex] = useState(0);
  const [messageFocus, setMessageFocus] = useState<{ id: string }>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [showJumpBottom, setShowJumpBottom] = useState(false);

  const openRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const messagesRevisionRef = useRef(-1);
  const unreadRevisionRef = useRef(-1);
  const readThroughRef = useRef(0);
  const readInFlightRef = useRef(false);
  const getInFlightRef = useRef(false);
  const rootRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const nearBottomRef = useRef(true);
  const scrolledToMention = useRef<typeof messageFocus>(undefined);

  const mentionOptions = useMemo(() => gameChatMentionOptions(members, memberId), [members, memberId]);
  const suggestions = mentionDraft ? findGameChatMentions(mentionOptions, mentionDraft.query) : [];
  const selectedMention = Math.min(mentionIndex, suggestions.length - 1);

  function updateMentionDraft(input: HTMLInputElement) {
    setMentionDraft(gameChatMentionAtCaret(input.value, input.selectionStart ?? input.value.length));
    setMentionIndex(0);
  }

  function chooseMention(option: GameChatMentionOption) {
    if (!mentionDraft) return;
    const token = "@" + option.token + " ";
    const next = draft.slice(0, mentionDraft.start) + token + draft.slice(mentionDraft.end);
    if (next.length > GAME_CHAT_MAX_LENGTH) {
      setError("Tin nhắn tối đa " + GAME_CHAT_MAX_LENGTH + " ký tự");
      return;
    }
    const caret = mentionDraft.start + token.length;
    setDraft(next);
    setMentionDraft(undefined);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(caret, caret);
    });
  }

  function onMentionKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (!suggestions.length || event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const next = (selectedMention + direction + suggestions.length) % suggestions.length;
      setMentionIndex(next);
      document.getElementById("gc-mention-" + next)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      chooseMention(suggestions[selectedMention]);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      setMentionDraft(undefined);
    }
  }

  const scrollToBottom = useCallback((smooth = false) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    nearBottomRef.current = true;
    setShowJumpBottom(false);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!open || !root) return;
    const viewport = window.visualViewport;
    const updatePosition = () => {
      const layoutHeight = document.documentElement.clientHeight;
      // The keyboard may resize only the visual viewport on mobile browsers.
      const visible = viewport?.scale === 1 ? viewport : undefined;
      const height = visible?.height ?? layoutHeight;
      const bottom = Math.max(0, layoutHeight - height - (visible?.offsetTop ?? 0));
      root.style.setProperty("--gc-viewport-height", `${Math.floor(height)}px`);
      root.style.setProperty("--gc-viewport-bottom", `${Math.ceil(bottom)}px`);
      root.toggleAttribute("data-short-viewport", height <= 460);
      if (nearBottomRef.current) scrollToBottom();
    };
    updatePosition();
    viewport?.addEventListener("resize", updatePosition);
    viewport?.addEventListener("scroll", updatePosition);
    window.addEventListener("resize", updatePosition);
    return () => {
      viewport?.removeEventListener("resize", updatePosition);
      viewport?.removeEventListener("scroll", updatePosition);
      window.removeEventListener("resize", updatePosition);
      root.style.removeProperty("--gc-viewport-height");
      root.style.removeProperty("--gc-viewport-bottom");
      root.removeAttribute("data-short-viewport");
    };
  }, [open, scrollToBottom]);

  const applyChatPayload = useCallback((data: ChatApiResponse) => {
    if (data.readThrough !== undefined && data.readThrough >= readThroughRef.current) {
      readThroughRef.current = data.readThrough;
      if (data.unreadCount !== undefined && data.revision >= unreadRevisionRef.current) {
        unreadRevisionRef.current = data.revision;
        setUnreadCount(data.unreadCount);
      }
    }
    if (!Array.isArray(data.messages) || data.revision < messagesRevisionRef.current) return;
    messagesRevisionRef.current = data.revision;
    const incoming = data.messages;
    const addedOthers = incoming.some(msg => msg.memberId !== memberId && !seenIdsRef.current.has(msg.id));
    seenIdsRef.current = new Set(incoming.map(msg => msg.id));
    setMessages(incoming);
    setLoaded(true);
    if (addedOthers && openRef.current && !nearBottomRef.current) setShowJumpBottom(true);
  }, [memberId]);

  const markRead = useCallback(async (message?: GameChatMessage) => {
    if (!message || !openRef.current || document.hidden || message.at <= readThroughRef.current || readInFlightRef.current) return;
    readInFlightRef.current = true;
    try {
      const response = await fetch(chatEndpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: message.id }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) applyChatPayload(await response.json() as ChatApiResponse);
    } catch {
      // The next refresh can retry the read update.
    } finally {
      readInFlightRef.current = false;
    }
  }, [applyChatPayload]);

  useEffect(() => {
    if (!open || !messages.length) return;
    const frame = window.requestAnimationFrame(() => {
      if (document.hidden || !nearBottomRef.current) return;
      scrollToBottom();
      void markRead(messages.at(-1));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, messages, markRead, scrollToBottom]);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (getInFlightRef.current) return;
    getInFlightRef.current = true;
    const includeOnline = openRef.current;
    try {
      const res = await fetch(chatEndpoint + (includeOnline ? "?online=1" : "?summary=1"), { cache: "no-store", signal });
      const data = await res.json() as ChatApiResponse;
      if (!res.ok) throw new Error(data.error || "Chưa tải được Chat");
      if (!signal?.aborted) {
        if (includeOnline) setOnlineMembers(data.onlineMembers);
        applyChatPayload(data);
        setError(prev => (prev.startsWith("Chưa tải được") ? "" : prev));
      }
    } catch (problem) {
      if (!signal?.aborted && openRef.current) {
        if (includeOnline) setOnlineMembers(undefined);
        setError(problem instanceof Error ? problem.message : "Chưa tải được Chat");
      }
    } finally {
      getInFlightRef.current = false;
    }
  }, [applyChatPayload]);

  useEffect(() => {
    let pending: AbortController | undefined;
    let nextHeartbeatAt = 0;
    function heartbeat() {
      const now = performance.now();
      if (document.hidden || pending || now < nextHeartbeatAt) return;
      nextHeartbeatAt = now + presenceIntervalMs / 2;
      const request = new AbortController();
      pending = request;
      const timeout = window.setTimeout(() => request.abort(), 10_000);
      void fetch(presenceEndpoint, { method: "POST", signal: request.signal })
        .catch(() => {})
        .finally(() => {
          window.clearTimeout(timeout);
          pending = undefined;
        });
    }
    heartbeat();
    const interval = window.setInterval(heartbeat, presenceIntervalMs);
    document.addEventListener("visibilitychange", heartbeat);
    window.addEventListener("online", heartbeat);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", heartbeat);
      window.removeEventListener("online", heartbeat);
      pending?.abort();
    };
  }, []);

  // Poll less frequently while the drawer is closed, and pause in hidden tabs.
  useEffect(() => {
    const controller = new AbortController();
    const initialTimer = window.setTimeout(() => {
      if (!document.hidden) void load(controller.signal);
    }, 0);

    const pollMs = open ? 3_000 : currentGame ? 8_000 : 30_000;
    const interval = window.setInterval(() => {
      if (!document.hidden) void load(controller.signal);
    }, pollMs);

    const onWake = () => {
      if (!document.hidden) void load(controller.signal);
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("online", onWake);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("online", onWake);
      controller.abort();
    };
  }, [open, load, currentGame]);

  // Close drawer cleanly on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        openRef.current = false;
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Open the drawer from a daily quest.
  useEffect(() => {
    const onOpenChat = (event: Event) => {
      const messageId = (event as CustomEvent<{ messageId?: string }>).detail?.messageId;
      openRef.current = true;
      setOpen(true);
      setError("");
      setShowJumpBottom(false);
      setMessageFocus(messageId ? { id: messageId } : undefined);
      nearBottomRef.current = !messageId;
      void load();
      if (messageId) return;
      window.requestAnimationFrame(() => {
        scrollToBottom(false);
        if (window.innerWidth > 640) inputRef.current?.focus();
      });
    };
    window.addEventListener("nhipdoi:open-game-chat", onOpenChat);
    return () => window.removeEventListener("nhipdoi:open-game-chat", onOpenChat);
  }, [load, scrollToBottom]);

  useEffect(() => {
    if (!open || !messageFocus || scrolledToMention.current === messageFocus) return;
    const message = document.getElementById("game-chat-message-" + messageFocus.id);
    if (!message) return;
    const frame = window.requestAnimationFrame(() => {
      scrolledToMention.current = messageFocus;
      message.scrollIntoView({ block: "nearest" });
      message.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, messageFocus, messages]);

  const toggleOpen = () => {
    unlockSound();
    if (soundEnabled) playSound("click");
    const next = !open;
    openRef.current = next;
    setOpen(next);
    if (next) {
      setMessageFocus(undefined);
      nearBottomRef.current = true;
      setError("");
      setShowJumpBottom(false);
      void load();
      window.requestAnimationFrame(() => {
        scrollToBottom(false);
        if (window.innerWidth > 640) inputRef.current?.focus();
      });
    }
  };

  const closeDrawer = () => {
    openRef.current = false;
    setOpen(false);
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const isNear = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
    nearBottomRef.current = isNear;
    if (isNear) {
      if (showJumpBottom) setShowJumpBottom(false);
      void markRead(messages.at(-1));
    }
  };

  const insertEmoji = (emoji: string) => {
    unlockSound();
    if (soundEnabled) playSound("click");
    setError("");
    setMentionDraft(undefined);
    setDraft(prev => {
      const next = prev.length > 0 && !prev.endsWith(" ") ? `${prev} ${emoji}` : `${prev}${emoji}`;
      return next.length <= GAME_CHAT_MAX_LENGTH ? next : prev;
    });
    inputRef.current?.focus();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    unlockSound();
    setSending(true);
    setError("");

    try {
      const res = await fetch(chatEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          ...(currentGame ? { game: normalizeGameSlug(currentGame) } : {}),
        }),
      });
      const data = await res.json() as ChatApiResponse;
      if (!res.ok) {
        throw new Error(data.error || (res.status === 429 ? "Bạn gửi hơi nhanh, chờ một chút nhé!" : "Chưa gửi được tin nhắn"));
      }
      setDraft("");
      setMentionDraft(undefined);
      if (soundEnabled) playSound("click");
      applyChatPayload(data);
      window.requestAnimationFrame(() => scrollToBottom(true));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Chưa gửi được tin nhắn");
    } finally {
      setSending(false);
      if (openRef.current && window.innerWidth > 640) {
        window.requestAnimationFrame(() => inputRef.current?.focus());
      }
    }
  };

  const nearLimit = draft.length >= GAME_CHAT_MAX_LENGTH - 50;
  const unreadLabel = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <aside ref={rootRef} className="gc-root" data-in-game={!!currentGame || undefined} aria-label="Chat">
      {open && (
        <section
          className="gc-drawer"
          role="dialog"
          aria-modal="false"
          aria-labelledby="gc-drawer-title"
        >
          <header className="gc-header">
            <div className="gc-header-brand">
              <div className="gc-header-copy">
                <h2 id="gc-drawer-title">Chat</h2>
                <small>Tin nhắn tự xóa sau 48 giờ</small>
              </div>
            </div>
            <button
              type="button"
              className="gc-close-btn"
              onClick={closeDrawer}
              aria-label="Đóng Chat"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </header>

          <GameVoicePanel voice={voice} members={members} />

          <details className="gc-presence">
            <summary>
              <span className="gc-presence-dot" data-online={!!onlineMembers?.length} aria-hidden="true" />
              <span>{onlineMembers ? `${onlineMembers.length} đang online` : "Thành viên online"}</span>
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            {onlineMembers?.length ? (
              <ul className="gc-presence-members" aria-label="Thành viên đang online">
                {onlineMembers.map(({ id, name, avatarId }) => (
                  <li key={id}>
                    <Avatar memberId={id} name={name} photoId={avatarId} size="small" />
                    <MemberName memberId={id} name={name} className="gc-presence-name" />
                    {id === memberId && <small>Bạn</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{onlineMembers ? "Chưa có thành viên online" : "Đang cập nhật danh sách"}</p>
            )}
          </details>

          <div
            ref={listRef}
            className="gc-messages"
            role="log"
            aria-live="polite"
            aria-relevant="additions"
            onScroll={handleScroll}
          >
            {!loaded ? (
              <div className="gc-empty" role="status">
                <LoaderCircle size={20} className="spin" aria-hidden="true" />
                <p>Đang kết nối Chat…</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="gc-empty">
                <p>Chưa có tin nhắn</p>
              </div>
            ) : (
              messages.map(msg => {
                const isOwn = msg.memberId === memberId;
                const badge = msg.game ? gameBadgeMeta[msg.game] : undefined;
                return (
                  <article
                    key={msg.id}
                    id={"game-chat-message-" + msg.id}
                    className="gc-msg-row"
                    data-own={isOwn || undefined}
                    data-focused={messageFocus?.id === msg.id || undefined}
                    tabIndex={messageFocus?.id === msg.id ? -1 : undefined}
                  >
                    {!isOwn && (
                      <span className="gc-msg-avatar">
                        <Avatar
                          memberId={msg.memberId}
                          name={msg.memberName}
                          size="small"
                          photoId={msg.avatarId}
                          profileLink={false}
                        />
                      </span>
                    )}
                    <div className="gc-bubble" data-own={isOwn || undefined}>
                      <div className="gc-bubble-meta">
                        {!isOwn && <strong className="gc-sender">{msg.memberName}</strong>}
                        {badge && (
                          <span className="gc-game-pill" data-tone={badge.tone}>
                            {badge.label}
                          </span>
                        )}
                        <time className="gc-time" dateTime={new Date(msg.at).toISOString()}>
                          {formatChatTime(msg.at)}
                        </time>
                      </div>
                      <ChatMessageText message={msg} />
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {showJumpBottom && (
            <button
              type="button"
              className="gc-jump-btn"
              onClick={() => scrollToBottom(true)}
            >
              <ArrowDown size={13} aria-hidden="true" /> Có tin nhắn mới
            </button>
          )}

          {error && (
            <p className="gc-error" role="alert">
              {error}
            </p>
          )}

          <div className="gc-reactions" role="group" aria-label="Chèn biểu cảm nhanh">
            {GAME_CHAT_QUICK_REACTIONS.map(emoji => (
              <button
                key={emoji}
                type="button"
                className="gc-emoji-btn"
                onClick={() => insertEmoji(emoji)}
                aria-label={`Chèn biểu cảm ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>

          <form className="gc-form" onSubmit={handleSubmit}>
            {!!suggestions.length && <div className="gc-mentions" id="gc-mentions" role="listbox" aria-label="Gợi ý nhắc tên">
              {suggestions.map((option, index) => <button type="button" key={option.memberId ?? "all"}
                id={"gc-mention-" + index} role="option" tabIndex={-1} aria-selected={selectedMention === index}
                onMouseDown={event => event.preventDefault()} onClick={() => chooseMention(option)}>
                <strong>{option.memberId ? "@" + option.label : "@ALL"}</strong>
                {option.token !== option.label && <small>{option.memberId ? option.token.slice(option.label.length).trim() : option.label}</small>}
              </button>)}
            </div>}
            <div className="gc-input-wrap">
              <input
                ref={inputRef}
                type="text"
                className="gc-input"
                data-near-limit={nearLimit || undefined}
                value={draft}
                maxLength={GAME_CHAT_MAX_LENGTH}
                placeholder="Nhắn tin, gõ @ để nhắc tên"
                aria-label="Nhập tin nhắn"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestions.length > 0}
                aria-controls={suggestions.length ? "gc-mentions" : undefined}
                aria-activedescendant={selectedMention >= 0 ? "gc-mention-" + selectedMention : undefined}
                disabled={sending}
                onKeyDown={onMentionKey}
                onSelect={event => updateMentionDraft(event.currentTarget)}
                onChange={event => {
                  setDraft(event.currentTarget.value);
                  updateMentionDraft(event.currentTarget);
                  if (error) setError("");
                }}
              />
              {nearLimit && (
                <span className="gc-char-count" aria-live="polite">
                  {draft.length}/{GAME_CHAT_MAX_LENGTH}
                </span>
              )}
            </div>
            <button
              type="submit"
              className="gc-send-btn"
              disabled={!draft.trim() || sending}
              aria-label="Gửi tin nhắn"
            >
              {sending ? (
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
              ) : (
                <Send size={15} aria-hidden="true" />
              )}
              <span>Gửi</span>
            </button>
          </form>
        </section>
      )}

      <div className="gc-corner-launchers">
        <button
          type="button"
          className="gc-launcher"
          data-open={open || undefined}
          aria-expanded={open}
          aria-label={
            unreadCount > 0 && !open
              ? `Mở Chat, ${unreadCount} tin nhắn chưa đọc`
              : open
                ? "Thu gọn Chat"
                : "Mở Chat"
          }
          onClick={toggleOpen}
        >
          {voice.status === "joined" && !open
            ? (voice.muted ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />)
            : <MessageCircle size={18} aria-hidden="true" />}
          <span className="gc-launcher-text">Chat</span>
          {unreadCount > 0 && !open && (
            <span className="gc-unread-badge" aria-hidden="true">
              {unreadLabel}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}
