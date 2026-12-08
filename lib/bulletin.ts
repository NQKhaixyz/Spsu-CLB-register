import type { Club, Member } from "./club";
import { isDesignatedAdministrator } from "./access";
import type { BulletinMedia } from "./bulletin-media";
import type { BulletinRichDocument } from "./bulletin-rich";

export const bulletinTitleLimit = 120;
export const bulletinContentLimit = 8000;
export const bulletinCommentLimit = 1500;

export const bulletinConfirmationLabels = {
  like: "Thả tim",
  comment: "Bình luận",
  both: "Thả tim và bình luận",
  either: "Thả tim hoặc bình luận",
} as const;
export type BulletinConfirmationMode = keyof typeof bulletinConfirmationLabels;
export const isBulletinConfirmationMode = (value: unknown): value is BulletinConfirmationMode =>
  typeof value === "string" && Object.hasOwn(bulletinConfirmationLabels, value);

type BulletinComment = {
  id: string;
  memberId: string;
  content: string;
  createdAt: number;
  editedAt?: number;
  deletedAt?: number;
  replyTo?: string;
  likedBy?: string[];
};

export type BulletinBody = {
  content: string;
  contentFormat?: "emphasis";
  richContent?: BulletinRichDocument;
};

export type BulletinPost = BulletinBody & {
  id: string;
  title: string;
  revision: number;
  createdAt?: number;
  createdBy?: string | null;
  publishAt?: number;
  archiveAt?: number;
  archivedAt?: number;
  /** Legacy scheduled deletion maps to scheduled archiving. */
  deleteAt?: number;
  likedBy?: string[];
  savedBy?: string[];
  comments?: BulletinComment[];
  media?: BulletinMedia[];
  confirmation?: { mode: BulletinConfirmationMode; startsAt: number };
  notice?: { id: string; appearsAt: number; readBy?: string[]; confirmedBy?: string[] };
};

export type BulletinAuthor = { memberId?: string; name: string; avatarId?: string };
export type BulletinCommentView = Omit<BulletinComment, "memberId" | "likedBy" | "deletedAt"> & {
  author: BulletinAuthor;
  canManage: boolean;
  liked: boolean;
  likeCount: number;
};
export type BulletinPostView = Omit<BulletinPost, "createdBy" | "deleteAt" | "likedBy" | "savedBy" | "comments" | "notice" | "confirmation"> & {
  author: BulletinAuthor;
  canManage: boolean;
  published: boolean;
  liked: boolean;
  likeCount: number;
  likers: BulletinAuthor[];
  saved: boolean;
  comments: BulletinCommentView[];
  confirmationMode?: BulletinConfirmationMode;
};

export type BulletinView = {
  posts: BulletinPostView[];
  archive: BulletinPostView[];
  nextChangeAt?: number;
};

export function isBulletinId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(value);
}

export function bulletinAuthorId(club: Club, post: BulletinPost) {
  if (post.createdBy !== undefined) return post.createdBy ?? undefined;
  const created = post.createdAt;
  if (created === undefined) return undefined;
  // Older posts omitted the author. Only use a matching creation record when
  // its title and timestamp identify the author unambiguously.
  const candidates = new Set<string>();
  for (const log of club.logs) {
    if (!log.actorId || !["Đăng bản tin", "Đăng bài", "Đăng bài đăng"].some(prefix => log.text === `${prefix} ${post.title}`)) continue;
    const at = Date.parse(log.at);
    if (at >= created && at - created <= 1000) candidates.add(log.actorId);
  }
  return candidates.size === 1 ? candidates.values().next().value : undefined;
}

const vietnamOffset = 7 * 60 * 60 * 1000;
export function bulletinDateInput(at?: number) {
  return at === undefined ? "" : new Date(at + vietnamOffset).toISOString().slice(0, 16);
}

export function parseBulletinDate(input: unknown) {
  if (input === undefined || input === "") return undefined;
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return NaN;
  const at = Date.parse(input + ":00+07:00");
  return Number.isFinite(at) && bulletinDateInput(at) === input ? at : NaN;
}

export const bulletinArchiveAt = (post: BulletinPost) => post.archiveAt ?? post.deleteAt;
export function bulletinArchivedAt(post: BulletinPost, now: number) {
  const scheduled = bulletinArchiveAt(post);
  return post.archivedAt ?? (scheduled !== undefined && scheduled <= now ? scheduled : undefined);
}
export const isBulletinPublished = (post: BulletinPost, now: number) =>
  (post.publishAt ?? 0) <= now && bulletinArchivedAt(post, now) === undefined;

export function bulletinConfirmationMatches(mode: BulletinConfirmationMode, liked: boolean, commented: boolean) {
  switch (mode) {
    case "like": return liked;
    case "comment": return commented;
    case "both": return liked && commented;
    case "either": return liked || commented;
  }
}

export function isBulletinConfirmed(post: BulletinPost, memberId: string) {
  const liked = post.likedBy?.includes(memberId) ?? false;
  if (!post.confirmation) return liked || post.notice?.confirmedBy?.includes(memberId) === true;
  return bulletinConfirmationMatches(post.confirmation.mode, liked,
    post.comments?.some(comment => comment.memberId === memberId && comment.deletedAt === undefined) ?? false);
}

export const canManageBulletin = (club: Club, post: BulletinPost, viewer: Member) =>
  viewer.active && (viewer.role === "admin" || bulletinAuthorId(club, post) === viewer.id);
export const canReadBulletin = (club: Club, post: BulletinPost, viewer: Member, now: number) =>
  viewer.active && (bulletinArchivedAt(post, now) !== undefined
    ? canManageBulletin(club, post, viewer)
    : viewer.role === "admin" || isBulletinPublished(post, now));

export function archiveBulletin(club: Club, post: BulletinPost, at: number) {
  if (post.createdBy === undefined) post.createdBy = bulletinAuthorId(club, post) ?? null;
  post.archivedAt = at;
  delete post.archiveAt;
  delete post.deleteAt;
}

export function pruneBulletinState(club: Club, now = Date.now()) {
  let postsChanged = false;
  for (const post of club.bulletinPosts ?? []) {
    if (post.archivedAt !== undefined) continue;
    const due = bulletinArchivedAt(post, now);
    if (due === undefined) continue;
    // The scheduled transition is already visible by timestamp before this housekeeping is persisted.
    archiveBulletin(club, post, due);
    postsChanged = true;
  }
  const uploads = club.bulletinUploads;
  if (!uploads?.some(upload => upload.expiresAt <= now)) return postsChanged;
  club.bulletinUploads = uploads.filter(upload => upload.expiresAt > now);
  return true;
}

export function bulletinView(club: Club, viewer: Member, now = Date.now()): BulletinView {
  const posts = club.bulletinPosts ?? [];
  const isAdmin = isDesignatedAdministrator(club, viewer);
  const people = new Map(club.members.map(({ id, name, avatarId }) => [id, { memberId: id, name, avatarId }]));
  const readable: BulletinPostView[] = posts
    .filter(post => canReadBulletin(club, post, viewer, now))
    .map(post => {
      const { createdBy: _createdBy, deleteAt: _deleteAt, notice: _notice, confirmation, likedBy, savedBy, comments, ...publicPost } = post;
      const archivedAt = bulletinArchivedAt(post, now);
      const likers = [...new Set(likedBy)].flatMap(id => {
        const person = people.get(id);
        return person ? [person] : [];
      });
      return {
        ...publicPost,
        ...(isAdmin && confirmation ? { confirmationMode: confirmation.mode } : {}),
        archiveAt: archivedAt === undefined ? bulletinArchiveAt(post) : undefined,
        archivedAt,
        author: people.get(bulletinAuthorId(club, post) ?? "") ?? { name: "Ban điều hành" },
        canManage: canManageBulletin(club, post, viewer),
        published: isBulletinPublished(post, now),
        liked: likedBy?.includes(viewer.id) ?? false,
        likeCount: likers.length,
        likers,
        saved: savedBy?.includes(viewer.id) ?? false,
        comments: (comments ?? []).filter(comment => comment.deletedAt === undefined).map(({ memberId, likedBy, deletedAt: _deletedAt, ...comment }) => ({
          ...comment,
          author: people.get(memberId) ?? { name: "Thành viên" },
          canManage: archivedAt === undefined && memberId === viewer.id,
          liked: likedBy?.includes(viewer.id) ?? false,
          likeCount: likedBy?.length ?? 0,
        })),
      };
    });
  const upcoming = posts.filter(post => bulletinArchivedAt(post, now) === undefined)
    .flatMap(post => [post.publishAt, bulletinArchiveAt(post)])
    .filter((at): at is number => at !== undefined && at > now);
  return {
    posts: readable.filter(post => post.archivedAt === undefined)
      .sort((a, b) => (b.publishAt ?? b.createdAt ?? 0) - (a.publishAt ?? a.createdAt ?? 0)),
    archive: readable.filter(post => post.archivedAt !== undefined)
      .sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0)),
    nextChangeAt: upcoming.length ? Math.min(...upcoming) : undefined,
  };
}
