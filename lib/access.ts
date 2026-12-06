import type { Club, Member } from "./club";

export const clubAdministratorLabel = "Quản trị viên";

export function isDesignatedAdministrator(club: Pick<Club, "ownerId">, member?: Member | null) {
  return member?.role === "admin" && !!club.ownerId && member.userId === club.ownerId;
}

export function withClubAccountAccess<T extends Pick<Club, "ownerId" | "members">>(club: T): T {
  const members = club.members.map((member): Member => {
    if (member.role !== "admin") return member;
    if (isDesignatedAdministrator(club, member)) {
      return member.name === clubAdministratorLabel ? member : { ...member, name: clubAdministratorLabel };
    }
    return { ...member, role: "member" };
  });
  return { ...club, members };
}

export function canInitializeClub(
  ownerEmail: string | undefined,
  visitorEmail: string,
) {
  const owner = ownerEmail?.trim().toLowerCase();
  return !!owner && owner === visitorEmail.trim().toLowerCase();
}
