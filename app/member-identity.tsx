"use client";

import { createContext, Fragment, useContext, type ReactNode } from "react";
import type { Member } from "../lib/club";
import type { ScoreStanding } from "../lib/score-ranks";
import type { GameTitleId } from "../lib/game-titles";
import { GameTitleBadge } from "./game-title-badge";

type MemberIdentity = {
  members: ReadonlyMap<string, Member>;
  monthlyRanks: ReadonlyMap<string, number>;
  monthlyScores: ReadonlyMap<string, ScoreStanding>;
  equippedGameTitles?: Readonly<Record<string, GameTitleId>>;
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
  const rank = memberId ? identity?.monthlyRanks.get(memberId) : undefined;
  const gameTitle = showGameTitle && memberId ? identity?.equippedGameTitles?.[memberId] : undefined;
  return <Tag className={["member-identity", gameTitle && "member-identity-with-title", className].filter(Boolean).join(" ")}>
    {gameTitle && <GameTitleBadge id={gameTitle} />}
    <span className="member-name" data-name-rank={rank && rank <= 5 ? rank : undefined}>{name ?? member?.name ?? "Thành viên"}</span>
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
  const rank = identity?.monthlyRanks.get(memberId);
  return <option value={memberId} data-name-rank={rank && rank <= 5 ? rank : undefined}>
    {name}{children}
  </option>;
}
