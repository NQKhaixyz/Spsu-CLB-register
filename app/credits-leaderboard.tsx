"use client";

import { Crown, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { formatCredits, type CreditsRanking } from "../lib/games";
import { gameTitles, type GameTitleId } from "../lib/game-titles";
import { PenguinMascot, SquirrelMascot } from "./animal-hosts";
import { MemberName, useMemberIdentity } from "./member-identity";
import { RankNumber } from "./scoreboard";
import { Avatar, Button } from "./ui";

function GameTitleBadge({ id }: { id?: GameTitleId }) {
  const title = gameTitles.find(item => item.id === id);
  return title ? <small className="credits-game-title"><span aria-hidden="true">{title.icon}</span> {title.name}</small> : null;
}

export default function CreditsLeaderboard({ memberId, workspaceRevision }: { memberId: string; workspaceRevision: number }) {
  const identity = useMemberIdentity();
  const [ranking, setRanking] = useState<CreditsRanking>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [savingTitle, setSavingTitle] = useState(false);

  useEffect(() => {
    let pending: AbortController | undefined;
    async function refresh() {
      if (document.hidden) return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const response = await fetch("/api/games?view=rank", { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 401) setRanking(undefined);
        if (!response.ok) throw new Error(response.status === 401 ? "Vui lòng đăng nhập để xem xếp hạng" : "Chưa tải được bảng xếp hạng");
        const next = await response.json() as CreditsRanking;
        if (controller.signal.aborted) return;
        setRanking(current => current && current.revision >= next.revision ? current : next);
        setError("");
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Chưa tải được bảng xếp hạng");
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      pending?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [workspaceRevision, retry]);

  async function selectTitle(value: string) {
    setSavingTitle(true);
    setError("");
    try {
      const response = await fetch("/api/games?view=rank", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: value || null }),
      });
      const result = await response.json() as CreditsRanking & { error?: string };
      if (!response.ok) throw new Error(result.error || "Chưa lưu được danh hiệu");
      setRanking(current => current && current.revision > result.revision ? current : result);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Chưa lưu được danh hiệu");
    } finally {
      setSavingTitle(false);
    }
  }

  const topThree = ranking && ranking.rows.length >= 3 ? [ranking.rows[1], ranking.rows[0], ranking.rows[2]] : [];

  return <section className="games-page credits-leaderboard-page" aria-label="Bảng vàng Thú cưng">
    <div className="games-heading">
      <div className="credits-leaderboard-title">
        <PenguinMascot size={42} />
        <div>
          <span className="games-eyebrow">KHO HẠT DẺ · VINH DANH THÚ CƯNG</span>
          <h1><Trophy size={26} aria-hidden="true" /> Bảng vàng Thú cưng</h1>
        </div>
        <SquirrelMascot size={42} />
      </div>
    </div>
    {error && <div className="games-message" role="status">
      <span>{error}</span>
      <Button variant="secondary" onClick={() => setRetry(current => current + 1)}>Thử lại</Button>
    </div>}
    {!ranking && !error && <p className="games-loading" role="status">Đang tải bảng xếp hạng…</p>}
    {ranking?.titles && <details className="games-card credits-title-collection">
      <summary>Danh hiệu của tôi · {ranking.titles.unlocked.length}/{gameTitles.length}</summary>
      <label className="credits-title-picker">
        Danh hiệu đang hiển thị
        <select value={ranking.titles.equipped ?? ""} disabled={savingTitle} onChange={event => void selectTitle(event.currentTarget.value)}>
          <option value="">Không đeo danh hiệu</option>
          {gameTitles.filter(title => ranking.titles?.unlocked.includes(title.id)).map(title =>
            <option key={title.id} value={title.id}>{title.icon} {title.name}</option>
          )}
        </select>
      </label>
      <p className="games-note">Thành tích Caro và Tiến lên tính từ các ván hoàn thành với người thật sau khi mở danh hiệu.</p>
      <ul className="credits-title-list">
        {gameTitles.map(title => <li key={title.id}>
          <GameTitleBadge id={title.id} />
          <span>{title.condition}</span>
          <small>{ranking.titles?.unlocked.includes(title.id) ? "Đã mở" : "Chưa mở"}</small>
        </li>)}
      </ul>
    </details>}
    {topThree.length === 3 && (
      <div className="credits-podium" aria-label="Top 3 dẫn đầu">
        {topThree.map(row => {
          const member = identity?.members.get(row.memberId);
          const name = member?.name ?? row.name;
          const place = row.rank <= 3 ? row.rank : 3;
          return (
            <article key={row.memberId} className="credits-podium-card" data-place={place} data-self={row.memberId === memberId || undefined}>
              <span className="credits-podium-medal">
                {place === 1 ? <Crown size={18} aria-hidden="true" /> : `#${place}`}
              </span>
              <Avatar name={name} memberId={row.memberId} photoId={member?.avatarId} size="medium" />
              <div className="credits-title-name"><MemberName as="strong" memberId={row.memberId} name={name} /><GameTitleBadge id={row.title} /></div>
              <span className="credits-podium-balance">{formatCredits(row.balanceCents)} <small>credits</small></span>
            </article>
          );
        })}
      </div>
    )}
    {ranking && (ranking.rows.length > 0 ? <section className="games-card credits-rank-card">
      <table className="scoreboard-table credits-rank-table" aria-label="Bảng xếp hạng credits">
        <thead><tr>
          <th className="score-rank-column" scope="col">Hạng</th>
          <th scope="col">Thành viên</th>
          <th className="score-numeric" scope="col" aria-sort="descending">Credits</th>
        </tr></thead>
        <tbody>
          {ranking.rows.map((row, index) => {
            const member = identity?.members.get(row.memberId);
            const name = member?.name ?? row.name;
            const ownRow = row.memberId === memberId;
            return <tr key={row.memberId} data-self={ownRow || undefined}>
              <td className="score-rank-column"><RankNumber rank={row.rank} /></td>
              <td><div className="score-person">
                <Avatar name={name} memberId={row.memberId} photoId={member?.avatarId} index={index} size="small" />
                <span className="credits-rank-name">
                  <MemberName as="strong" memberId={row.memberId} name={name} />
                  <GameTitleBadge id={row.title} />
                  {ownRow && <small className="score-self">Bạn</small>}
                </span>
              </div></td>
              <td className="score-numeric"><strong className="credits-rank-amount">{formatCredits(row.balanceCents)}</strong></td>
            </tr>;
          })}
        </tbody>
      </table>
    </section> : <p className="games-note">Chưa có thành viên trong bảng xếp hạng</p>)}
  </section>;
}
