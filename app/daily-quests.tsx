"use client";

import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Gift,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  DAILY_QUEST_MAX_CREDITS,
  type DailyQuestClaimReceipt,
  type DailyQuestGame,
  type DailyQuestItemView,
  type DailyQuestsView,
} from "../lib/daily-quests";
import { dateLabel } from "../lib/club";
import { formatCredits } from "../lib/games";
import { PenguinMascot, SquirrelMascot } from "./animal-hosts";
import { useGameSound } from "./game-sound";
import { Button } from "./ui";

const endpoint = "/api/games/quests";
const numberFormat = new Intl.NumberFormat("vi-VN");

const gameLabels: Record<DailyQuestGame, string> = {
  "tien-len": "Tiến Lên",
  "co-ca-ngua": "Cá Ngựa",
  "nhip-pho": "Phố Mèo",
  baccarat: "Baccarat",
  blackjack: "Xì Dách",
  "mystery-box": "Roulette 3D",
  xo: "Cờ XO",
  coinflip: "Tung Xu",
  wheel: "Vòng Quay",
};

type FilterMode = "all" | "ready" | "pending" | "claimed";

type QuestsResponse = DailyQuestsView & {
  revision: number;
  error?: string;
} & Partial<DailyQuestClaimReceipt>;

function formatResetCountdown(msRemaining: number) {
  const safeMs = Math.max(0, msRemaining);
  const totalMinutes = Math.floor(safeMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} giờ ${String(minutes).padStart(2, "0")} phút`;
}

export default function DailyQuestsPanel({
  onOpenGame,
  onBalanceChange,
}: {
  onOpenGame: (game: DailyQuestGame) => void;
  onBalanceChange?: (balanceCents: number) => void;
}) {
  const { enabled: soundEnabled, play: playSound, unlock: unlockSound } = useGameSound();
  const [view, setView] = useState<QuestsResponse | null>(null);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [collapsed, setCollapsed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadQuests = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      const data = await response.json() as QuestsResponse;
      if (!response.ok) throw new Error(data.error || "Chưa tải được nhiệm vụ hằng ngày");
      if (!signal?.aborted) {
        setView(data);
        setNowMs(data.serverNow ?? Date.now());
        setError("");
      }
    } catch (problem) {
      if (!signal?.aborted) {
        setError(problem instanceof Error ? problem.message : "Chưa tải được nhiệm vụ hằng ngày");
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const initTimer = window.setTimeout(() => {
      if (!document.hidden) void loadQuests(controller.signal);
    }, 0);
    const clockTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    const refresh = () => {
      if (!document.hidden) void loadQuests(controller.signal);
    };
    const pollTimer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(clockTimer);
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      controller.abort();
    };
  }, [loadQuests]);

  const handleClaim = async (command: { kind: "claim"; questId: string } | { kind: "claimAll" }) => {
    if (busyId) return;
    unlockSound();
    const key = command.kind === "claimAll" ? "__all__" : command.questId;
    setBusyId(key);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      const data = await response.json() as QuestsResponse;
      if (!response.ok) throw new Error(data.error || "Chưa nhận được thưởng nhiệm vụ");
      setView(data);
      setNowMs(data.serverNow ?? Date.now());
      if (soundEnabled) playSound("gain");
      const gained = data.claimedCredits ?? 0;
      const loanNote = data.loanRepaymentCents
        ? ` (tự trả nợ -${formatCredits(data.loanRepaymentCents)} credits)`
        : "";
      setNotice(`+${numberFormat.format(gained)} Hạt Dẻ Credits đã vào ví${loanNote}!`);
      onBalanceChange?.(data.balanceCents);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Chưa nhận được thưởng nhiệm vụ");
    } finally {
      setBusyId(null);
    }
  };

  const handleQuestAction = (quest: DailyQuestItemView) => {
    unlockSound();
    if (soundEnabled) playSound("click");
    if (quest.game === "chat") {
      window.dispatchEvent(new CustomEvent("nhipdoi:open-game-chat"));
      return;
    }
    if (quest.game !== "all") {
      onOpenGame(quest.game);
      return;
    }
    const nextUnplayed = view?.allGames.find(game => !view.playedGames.includes(game));
    if (nextUnplayed) onOpenGame(nextUnplayed);
  };

  const quests = view?.quests ?? [];
  const filteredQuests = quests.filter(quest => {
    if (filter === "ready") return quest.claimable;
    if (filter === "pending") return !quest.completed;
    if (filter === "claimed") return quest.claimed;
    return true;
  });

  const earnedCredits = view?.earnedCredits ?? 0;
  const maxCredits = view?.maxCredits ?? DAILY_QUEST_MAX_CREDITS;
  const capPct = Math.min(100, Math.round((earnedCredits / maxCredits) * 100));
  const playedSet = new Set(view?.playedGames ?? []);
  const allGames = view?.allGames ?? (Object.keys(gameLabels) as DailyQuestGame[]);
  const resetText = view ? formatResetCountdown(view.resetAt - nowMs) : "00:00 VN";

  return (
    <section className="dq-shell" aria-labelledby="dq-heading">
      <header className="dq-header">
        <div className="dq-head-left">
          <div className="dq-mascot-badge">
            <SquirrelMascot size={38} />
          </div>
          <div className="dq-title-wrap">
            <span className="dq-eyebrow">
              <Gift size={13} aria-hidden="true" /> THỬ THÁCH MỖI NGÀY · ĐỦ 9 TRÒ
            </span>
            <div className="dq-heading-row">
              <h2 id="dq-heading">Nhiệm Vụ Hằng Ngày</h2>
              <span className="dq-reset-pill" title="Tự làm mới lúc 00:00 giờ Việt Nam">
                <Clock size={12} aria-hidden="true" /> Làm mới sau {resetText}
              </span>
            </div>
            <p className="dq-subtitle">
              Vui chơi qua đủ <strong>9 trò thú cưng</strong> và nhắn Chat tổng để gom tối đa{" "}
              <strong>{numberFormat.format(maxCredits)} Hạt Dẻ Credits</strong> mỗi ngày!
            </p>
          </div>
        </div>

        <div className="dq-head-right">
          <div className="dq-cap-card" aria-label="Hạn mức thưởng hôm nay">
            <div className="dq-cap-top">
              <span><Coins size={14} aria-hidden="true" /> Quà hôm nay</span>
              <strong>{numberFormat.format(earnedCredits)} / {numberFormat.format(maxCredits)} cr</strong>
            </div>
            <div className="dq-cap-track" aria-hidden="true">
              <div className="dq-cap-fill" style={{ width: `${capPct}%` }} />
            </div>
            <small>
              {view && view.remainingCredits === 0
                ? "Đã gom trọn 2.000 credits hôm nay!"
                : `Còn nhận thêm được ${numberFormat.format(view?.remainingCredits ?? maxCredits)} cr`}
            </small>
          </div>

          <div className="dq-head-buttons">
            {(view?.readyCount ?? 0) > 0 && (
              <Button
                className="dq-claim-all-btn"
                disabled={!!busyId}
                onClick={() => handleClaim({ kind: "claimAll" })}
              >
                <Sparkles size={15} aria-hidden="true" />
                {busyId === "__all__"
                  ? "Đang nhận…"
                  : `Nhận tất cả (+${numberFormat.format(view?.readyCredits ?? 0)} cr)`}
              </Button>
            )}
            <button
              type="button"
              className="dq-collapse-btn"
              aria-expanded={!collapsed}
              onClick={() => setCollapsed(prev => !prev)}
            >
              {collapsed ? (
                <>Mở ({quests.length}) <ChevronDown size={15} aria-hidden="true" /></>
              ) : (
                <>Thu gọn <ChevronUp size={15} aria-hidden="true" /></>
              )}
            </button>
          </div>
        </div>
      </header>

      {view?.event && <aside className="dq-event" aria-label={view.event.name}>
        <div>
          <h3>{view.event.name}</h3>
          <p>{dateLabel(view.event.startDate)} – {dateLabel(view.event.endDate)} · Hoàn thành {view.totalCount}/{view.totalCount} nhiệm vụ để nhận {view.event.pointsPerDay} điểm sự kiện mỗi ngày</p>
        </div>
        <div className="dq-event-progress">
          <strong>{view.event.earnedPoints}/{view.event.maxPoints} điểm sự kiện</strong>
          <small>{view.event.awardedToday ? "Đã cộng điểm hôm nay" : `Hôm nay hoàn thành ${view.completedCount}/${view.totalCount} nhiệm vụ`}</small>
        </div>
      </aside>}

      {error && <p className="dq-alert dq-alert-error" role="alert">{error}</p>}
      {notice && <p className="dq-alert dq-alert-success" role="status"><Sparkles size={15} aria-hidden="true" /> {notice}</p>}

      {/* 9-Game Tour Strip */}
      <div className="dq-tour-strip" aria-label="Tiến độ 9 trò chơi hôm nay">
        <div className="dq-tour-head">
          <span className="dq-tour-label">
            <Award size={15} aria-hidden="true" />
            Hành trình đủ 9 trò hôm nay: <strong>{playedSet.size}/{allGames.length}</strong>
          </span>
          <small>Nhấn vào trò chưa tick để chơi ngay</small>
        </div>
        <div className="dq-tour-pills">
          {allGames.map(game => {
            const done = playedSet.has(game);
            return (
              <button
                key={game}
                type="button"
                className="dq-tour-pill"
                data-done={done || undefined}
                onClick={() => onOpenGame(game)}
              >
                {done ? <Check size={13} aria-hidden="true" /> : <span className="dq-tour-dot" aria-hidden="true" />}
                <span>{gameLabels[game]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="dq-toolbar" role="group" aria-label="Lọc nhiệm vụ">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              Tất cả <small>{quests.length}</small>
            </button>
            <button type="button" aria-pressed={filter === "ready"} onClick={() => setFilter("ready")}>
              Có thể nhận <small>{view?.readyCount ?? 0}</small>
            </button>
            <button type="button" aria-pressed={filter === "pending"} onClick={() => setFilter("pending")}>
              Chưa xong <small>{quests.filter(q => !q.completed).length}</small>
            </button>
            <button type="button" aria-pressed={filter === "claimed"} onClick={() => setFilter("claimed")}>
              Đã nhận <small>{quests.filter(q => q.claimed).length}</small>
            </button>
          </div>

          {!view && !error ? (
            <p className="dq-empty" role="status">Bé Cánh Cụt đang mở sổ nhiệm vụ hôm nay…</p>
          ) : filteredQuests.length === 0 ? (
            <div className="dq-empty">
              <PenguinMascot size={28} />
              <span>Không có nhiệm vụ nào trong mục này. Chuyển sang &ldquo;Tất cả&rdquo; để xem nhé!</span>
            </div>
          ) : (
            <div className="dq-grid">
              {filteredQuests.map(quest => {
                const pct = Math.min(100, Math.round((quest.progress / Math.max(1, quest.target)) * 100));
                const nextUnplayed = quest.game === "all"
                  ? allGames.find(game => !playedSet.has(game))
                  : undefined;

                return (
                  <article
                    key={quest.id}
                    className="dq-card"
                    data-accent={quest.accent}
                    data-claimed={quest.claimed || undefined}
                    data-claimable={quest.claimable || undefined}
                  >
                    <div className="dq-card-top">
                      <span className="dq-card-badge" data-category={quest.category}>{quest.badge}</span>
                      <span className="dq-reward-pill" data-claimed={quest.claimed || undefined}>
                        <Coins size={12} aria-hidden="true" /> +{numberFormat.format(quest.rewardCredits)} cr
                      </span>
                    </div>

                    <div className="dq-card-body">
                      <h3>{quest.title}</h3>
                      <p>{quest.description}</p>
                    </div>

                    <div className="dq-progress-wrap">
                      <div className="dq-progress-track" aria-hidden="true">
                        <div className="dq-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="dq-progress-count">
                        {quest.progress}/{quest.target}
                      </span>
                    </div>

                    <div className="dq-card-footer">
                      {quest.claimed ? (
                        <span className="dq-claimed-pill">
                          <CheckCircle2 size={14} aria-hidden="true" /> Đã nhận thưởng
                        </span>
                      ) : quest.claimable ? (
                        <Button
                          className="dq-claim-btn"
                          disabled={!!busyId}
                          onClick={() => handleClaim({ kind: "claim", questId: quest.id })}
                        >
                          <Gift size={14} aria-hidden="true" />
                          {busyId === quest.id ? "Đang nhận…" : `Nhận +${numberFormat.format(quest.rewardCredits)} cr`}
                        </Button>
                      ) : quest.game === "chat" ? (
                        <Button
                          variant="secondary"
                          className="dq-go-btn"
                          onClick={() => handleQuestAction(quest)}
                        >
                          <MessageCircle size={14} aria-hidden="true" /> Nhắn Chat tổng
                        </Button>
                      ) : quest.game === "all" ? (
                        <Button
                          variant="secondary"
                          className="dq-go-btn"
                          disabled={!nextUnplayed}
                          onClick={() => handleQuestAction(quest)}
                        >
                          {nextUnplayed ? (
                            <>Chơi {gameLabels[nextUnplayed]} <ArrowRight size={14} aria-hidden="true" /></>
                          ) : (
                            "Đã đủ 9 trò!"
                          )}
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          className="dq-go-btn"
                          onClick={() => handleQuestAction(quest)}
                        >
                          Chơi ngay <ArrowRight size={14} aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
