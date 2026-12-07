"use client";

import { createContext, Fragment, useContext, type ReactNode } from "react";
import type { Member } from "../lib/club";
import type { ScoreStanding } from "../lib/score-ranks";
import type { GameTitleId } from "../lib/game-titles";
import { GameTitleBadge } from "./game-title-badge";

type MemberIdentity = {
  members: ReadonlyMap<string, Member>;
  weeklyRanks: ReadonlyMap<string, number>;
  monthlyRanks: ReadonlyMap<string, number>;
  weeklyScores: ReadonlyMap<string, ScoreStanding>;
  monthlyScores: ReadonlyMap<string, ScoreStanding>;
  equippedGameTitles?: Readonly<Record<string, GameTitleId>>;
  rankWeek: string;
  rankMonth: string;
  openProfile: (memberId: string) => void;
};

export const MemberIdentityContext = createContext<MemberIdentity | null>(null);
export const useMemberIdentity = () => useContext(MemberIdentityContext);

export function MemberName({ memberId, name, as: Tag = "span", className, showGameTitle }: {
  memberId?: string; name?: string; as?: "span" | "strong"; className?: string; showGameTitle?: boolean;
}) {
  const identity = useMemberIdentity();
  const member = memberId ? identity?.members.get(memberId) : undefined;
  const rank = memberId ? identity?.weeklyRanks.get(memberId) : undefined;
  return <Tag className={className ? `member-identity ${className}` : "member-identity"}>
    <span className="member-name" data-weekly-rank={rank}>{name ?? member?.name ?? "Thành viên"}</span>
    {showGameTitle && memberId && <GameTitleBadge id={identity?.equippedGameTitles?.[memberId]} />}
  </Tag>;
}

export function MemberNames({ memberIds, fallback, separator = ", ", short = false }: {
  memberIds: readonly string[]; fallback: string; separator?: string; short?: boolean;
}) {
  const identity = useMemberIdentity();
  const members = memberIds.flatMap(id => {
    const member = identity?.members.get(id);
    return member ? [member] : [];
  });
  return members.length ? members.map((member, index) => (
    <Fragment key={member.id}>
      {index ? separator : ""}
      <MemberName memberId={member.id} name={short ? member.name.split(" ").slice(-2).join(" ") : member.name} />
    </Fragment>
  )) : fallback;
}

export function MemberOption({ memberId, children }: { memberId: string; children?: ReactNode }) {
  const identity = useMemberIdentity();
  const name = identity?.members.get(memberId)?.name ?? "Thành viên";
  const rank = identity?.weeklyRanks.get(memberId);
  return <option value={memberId} data-weekly-rank={rank}>
    {name}{children}
  </option>;
}
