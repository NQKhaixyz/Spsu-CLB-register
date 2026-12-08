"use client";

import { Archive, ArchiveRestore, Bookmark, CalendarClock, ChevronLeft, Ellipsis, FileText, Heart, ImagePlus, MessageCircle, Newspaper, Pencil, Plus, Share2, Trash2, Video } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { bulletinCommentLimit, parseBulletinDate, type BulletinAuthor, type BulletinBody, type BulletinCommentView, type BulletinPostView } from "../lib/bulletin";
import { bulletinDocumentAccept } from "../lib/bulletin-media";
import { uid, type Member } from "../lib/club";
import { BulletinAttachments } from "./bulletin-attachments";
import { BulletinComposer, bulletinVideoAccept, type BulletinMediaSelection } from "./bulletin-composer";
import { BulletinText } from "./bulletin-text";
import { Avatar, Button, Dialog, Empty, Field } from "./ui";
import { MemberName } from "./member-identity";

type BulletinViewer = Pick<Member, "id" | "name" | "avatarId">;
type PostChange = "delete" | "archive" | "restore";
type Overlay =
  | { mode: "edit"; id: string; original?: BulletinPostView; selection?: BulletinMediaSelection }
  | { mode: "likes"; id: string }
  | { mode: "share"; original: BulletinPostView }
  | { mode: "postChange"; change: PostChange; original: BulletinPostView };
type BulletinAction = "saveBulletinPost" | "deleteBulletinPost" | "setBulletinLike" | "setBulletinSaved"
  | "archiveBulletinPost" | "restoreBulletinPost"
  | "commentOnBulletin" | "setBulletinCommentLike" | "editBulletinComment" | "deleteBulletinComment";
type Act = (action: BulletinAction, data: Record<string, unknown>, message: string) => Promise<boolean>;
type Feed = "all" | "liked" | "saved" | "scheduled";
const feedTabs: { id: Feed; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "liked", label: "Đã thích" },
  { id: "saved", label: "Đã lưu" },
  { id: "scheduled", label: "Đã hẹn" },
];
const bulletinClock = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short", timeStyle: "short", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh",
});
const compactCount = new Intl.NumberFormat("vi-VN", { notation: "compact" });
const postChanges = {
  delete: { action: "deleteBulletinPost", message: "Đã xóa bài đăng", title: "Xóa bài đăng", confirm: "Xóa bài đăng" },
  archive: { action: "archiveBulletinPost", message: "Đã lưu trữ bài đăng", title: "Lưu trữ bài đăng", confirm: "Lưu trữ" },
  restore: { action: "restoreBulletinPost", message: "Đã khôi phục bài đăng", title: "Khôi phục bài đăng", confirm: "Khôi phục" },
} as const;

function Byline({ author, time, editedAt, archivedAt, scheduled = false, small = false, profileLink = true }: {
  author: BulletinAuthor; time?: number; editedAt?: number; archivedAt?: number;
  scheduled?: boolean; small?: boolean; profileLink?: boolean;
}) {
  return <div className="bulletin-byline">
    <Avatar memberId={author.memberId} name={author.name} photoId={author.avatarId} size={small ? "small" : ""} profileLink={profileLink} />
    <div>
      <MemberName as="strong" memberId={author.memberId} name={author.name} />
      {time !== undefined && <time dateTime={new Date(time).toISOString()}>
        {scheduled && "Hẹn đăng "}{bulletinClock.format(time)}
      </time>}
      {archivedAt !== undefined && <time dateTime={new Date(archivedAt).toISOString()}>
        Đã lưu trữ {bulletinClock.format(archivedAt)}
      </time>}
      {editedAt !== undefined && <small className="bulletin-comment-edited" title={bulletinClock.format(editedAt)}>Đã chỉnh sửa</small>}
    </div>
  </div>;
}

function PostHeader({ post, archived, onEdit, onChange }: {
  post: BulletinPostView; archived: boolean; onEdit: () => void; onChange: (change: PostChange) => void;
}) {
  const actions = archived ? [
    { label: "Khôi phục bài đăng", Icon: ArchiveRestore, run: () => onChange("restore") },
    { label: "Xóa vĩnh viễn", Icon: Trash2, run: () => onChange("delete") },
  ] : [
    { label: "Sửa bài đăng", Icon: Pencil, run: onEdit },
    { label: "Lưu trữ bài đăng", Icon: Archive, run: () => onChange("archive") },
    { label: "Xóa bài đăng", Icon: Trash2, run: () => onChange("delete") },
  ];
  const scheduled = archived ? (post.publishAt ?? 0) > (post.archivedAt ?? 0) : !post.published;
  return <header className="bulletin-post-header">
    <Byline author={post.author} time={post.publishAt ?? post.createdAt} archivedAt={post.archivedAt} scheduled={scheduled} />
    {post.canManage && <details className="bulletin-post-menu">
      <summary aria-label={`Quản lý bài đăng ${post.title}`}><Ellipsis size={20} aria-hidden="true" /></summary>
      <div className="bulletin-post-menu-items">
        {actions.map(({ label, Icon, run }) => <button key={label} type="button" onClick={event => {
          event.currentTarget.closest("details")?.removeAttribute("open");
          run();
        }}><Icon size={15} aria-hidden="true" /> {label}</button>)}
      </div>
    </details>}
  </header>;
}

function PostActions({ post, busy, act, onDiscuss, onShare, onLikes }: {
  post: BulletinPostView; busy: boolean; act: Act; onDiscuss: () => void; onShare: () => void; onLikes: () => void;
}) {
  return <div className="bulletin-actions bulletin-post-actions" aria-label="Tương tác với bài đăng" role="group">
    <div className="bulletin-reactions">
      <button type="button" aria-pressed={post.liked} disabled={busy} aria-label="Thích" title={post.liked ? "Bỏ thích" : "Thích"}
        onClick={() => void act("setBulletinLike", { postId: post.id, liked: !post.liked }, post.liked ? "Đã bỏ thích" : "Đã thích bài đăng")}>
        <Heart size={19} aria-hidden="true" />
      </button>
      {post.likeCount > 0 && <button type="button" className="bulletin-like-count" onClick={onLikes}
        aria-label={`Xem ${post.likeCount} lượt thích`} title="Xem người đã thích">
        {compactCount.format(post.likeCount)}
      </button>}
    </div>
    <button type="button" onClick={onDiscuss} aria-label={`${post.comments.length} bình luận`} title="Bình luận">
      <MessageCircle size={19} aria-hidden="true" /> <span aria-hidden="true">{compactCount.format(post.comments.length)}</span>
    </button>
    <button type="button" aria-pressed={post.saved} disabled={busy}
      aria-label={post.saved ? "Đã lưu" : "Lưu"} title={post.saved ? "Bỏ lưu" : "Lưu"}
      onClick={() => void act("setBulletinSaved", { postId: post.id, saved: !post.saved }, post.saved ? "Đã bỏ lưu bài đăng" : "Đã lưu bài đăng")}>
      <Bookmark size={19} aria-hidden="true" />
    </button>
    <button type="button" onClick={onShare} aria-label="Chia sẻ" title="Chia sẻ"><Share2 size={19} aria-hidden="true" /></button>
  </div>;
}

function CommentThread({ post, me, busy, act, readOnly }: {
  post: BulletinPostView; me: BulletinViewer; busy: boolean; act: Act; readOnly: boolean;
}) {
  const [draftId, setDraftId] = useState(uid);
  const [replyId, setReplyId] = useState<string>();
  const [change, setChange] = useState<{ mode: "edit" | "delete"; comment: BulletinCommentView }>();
  const editor = useRef<HTMLTextAreaElement>(null);
  const commentsById = new Map(post.comments.map(comment => [comment.id, comment]));
  const reply = replyId ? commentsById.get(replyId) : undefined;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (replyId && !reply) return;
    const form = event.currentTarget;
    const content = new FormData(form).get("comment");
    if (await act("commentOnBulletin", {
      id: draftId, postId: post.id, content, replyTo: replyId,
    }, reply ? "Đã gửi trả lời" : "Đã gửi bình luận")) {
      form.reset();
      setReplyId(undefined);
      setDraftId(uid());
    }
  }

  async function saveComment(event: FormEvent<HTMLFormElement>, comment: BulletinCommentView) {
    event.preventDefault();
    const content = new FormData(event.currentTarget).get("content");
    if (await act("editBulletinComment", { postId: post.id, commentId: comment.id, content,
      previousEditedAt: comment.editedAt }, "Đã chỉnh sửa bình luận")) setChange(undefined);
  }

  return <section className="bulletin-thread" aria-label="Bình luận">
    <h2>Bình luận <span>{post.comments.length}</span></h2>
    {post.comments.length ? <ol className="bulletin-replies">
      {post.comments.map(comment => {
        const parent = comment.replyTo ? commentsById.get(comment.replyTo) : undefined;
        const pending = !readOnly && comment.canManage && change?.comment.id === comment.id ? change : undefined;
        return <li key={comment.id} className={comment.replyTo ? "bulletin-reply is-reply" : "bulletin-reply"}>
          <Byline author={comment.author} time={comment.createdAt} editedAt={comment.editedAt} small />
          {comment.replyTo && <span className="bulletin-reply-label">
            Trả lời {parent ? <MemberName memberId={parent.author.memberId} name={parent.author.name} /> : "bình luận đã xóa"}
          </span>}
          {pending?.mode === "edit" ? <form className="bulletin-comment-change"
            onSubmit={event => void saveComment(event, pending.comment)}>
            <Field label="Nội dung bình luận">
              <textarea name="content" defaultValue={pending.comment.content} rows={3} required maxLength={bulletinCommentLimit} disabled={busy} />
            </Field>
            <div>
              <Button variant="secondary" disabled={busy} onClick={() => setChange(undefined)}>Quay lại</Button>
              <Button type="submit" disabled={busy}>Lưu thay đổi</Button>
            </div>
          </form> : <p>{comment.content}</p>}
          {pending?.mode === "delete" && <div className="bulletin-comment-change">
            <p>Xóa bình luận này?</p>
            <div>
              <Button variant="secondary" disabled={busy} onClick={() => setChange(undefined)}>Quay lại</Button>
              <Button variant="danger" disabled={busy} onClick={async () => {
                if (await act("deleteBulletinComment", { postId: post.id, commentId: comment.id,
                  previousEditedAt: pending.comment.editedAt }, "Đã xóa bình luận")) setChange(undefined);
              }}>Xác nhận xóa</Button>
            </div>
          </div>}
          {!readOnly && !pending && <div className="bulletin-actions">
            <button type="button" aria-pressed={comment.liked} disabled={busy}
              onClick={() => void act("setBulletinCommentLike", {
                postId: post.id, commentId: comment.id, liked: !comment.liked,
              }, comment.liked ? "Đã bỏ thích bình luận" : "Đã thích bình luận")}>
              <Heart size={15} aria-hidden="true" /> {comment.likeCount ? `${comment.likeCount} lượt thích` : "Thích"}
            </button>
            <button type="button" disabled={busy} onClick={() => {
              setReplyId(comment.id);
              editor.current?.focus();
            }}>Trả lời</button>
            {comment.canManage && <>
              <button type="button" disabled={busy} aria-label="Chỉnh sửa bình luận"
                onClick={() => setChange({ mode: "edit", comment })}>Chỉnh sửa</button>
              <button type="button" disabled={busy} aria-label="Xóa bình luận"
                onClick={() => setChange({ mode: "delete", comment })}>Xóa</button>
            </>}
          </div>}
        </li>;
      })}
    </ol> : <p className="hint">Chưa có bình luận</p>}
    {!readOnly && <form className="bulletin-comment-form" onSubmit={send}>
      <Avatar memberId={me.id} name={me.name} photoId={me.avatarId} />
      <div>
        {replyId && <div className="bulletin-replying">
          {reply ? <span>Đang trả lời <MemberName memberId={reply.author.memberId} name={reply.author.name} /></span>
            : <span>Bình luận bạn định trả lời đã bị xóa</span>}
          <button type="button" className="text-button" disabled={busy} onClick={() => setReplyId(undefined)}>Bỏ trả lời</button>
        </div>}
        <Field label={reply ? "Viết trả lời" : "Viết bình luận"}>
          <textarea id="bulletin-comment" ref={editor} name="comment" rows={2} maxLength={bulletinCommentLimit} required />
        </Field>
        <Button type="submit" disabled={busy || (!!replyId && !reply)}>{replyId ? "Gửi trả lời" : "Gửi bình luận"}</Button>
      </div>
    </form>}
  </section>;
}

function SharePost({ post, onClose }: { post: BulletinPostView; onClose: () => void }) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set("tin", post.id);
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url.href);
      setMessage("Đã sao chép link");
    } catch {
      input.current?.focus();
      input.current?.select();
      setMessage("Link đã được chọn để bạn sao chép");
    }
  }

  return <Dialog title="Chia sẻ bài đăng" description={post.title} onClose={onClose}>
    <Field label="Link bài đăng">
      <input ref={input} value={url.href} type="url" readOnly onFocus={event => event.currentTarget.select()} />
    </Field>
    {message && <p className="hint" role="status">{message}</p>}
    <div className="form-footer">
      <Button variant="secondary" onClick={onClose}>Đóng</Button>
      <Button onClick={() => void copyLink()}>Sao chép link</Button>
    </div>
  </Dialog>;
}

export default function BulletinBoard({ posts, nextChangeAt, me, isAdmin, busy, archived = false, linkedPostId, onDismissLink, onOpen, onViewPost, onAction }: {
  posts: BulletinPostView[];
  nextChangeAt?: number;
  me: BulletinViewer;
  isAdmin: boolean;
  busy: boolean;
  archived?: boolean;
  linkedPostId?: string;
  onDismissLink: () => void;
  onOpen: (signal: AbortSignal) => Promise<void>;
  onViewPost?: (postId: string) => void;
  onAction: Act;
}) {
  const [readingId, setReadingId] = useState(linkedPostId);
  const [feed, setFeed] = useState<Feed>("all");
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const threadTitle = useRef<HTMLHeadingElement>(null);
  const quickPhoto = useRef<HTMLInputElement>(null);
  const quickVideo = useRef<HTMLInputElement>(null);
  const quickDocument = useRef<HTMLInputElement>(null);
  const closeOverlay = useCallback(() => setOverlay(null), []);
  const selected = posts.find(post => post.id === readingId);
  const likedPost = overlay?.mode === "likes" ? posts.find(post => post.id === overlay.id) : undefined;
  const original = overlay?.mode === "edit" ? overlay.original : undefined;
  const scheduled = posts.filter(post => !post.published);
  const visible = archived ? posts : posts.filter(post => feed === "scheduled" ? !post.published :
    post.published && (feed === "all" || (feed === "liked" && post.liked) || (feed === "saved" && post.saved)));

  useEffect(() => {
    const controller = new AbortController();
    void onOpen(controller.signal);
    return () => controller.abort();
  }, [onOpen, readingId]);
  const selectedId = selected?.id;
  useEffect(() => {
    if (!archived && selectedId) onViewPost?.(selectedId);
  }, [archived, selectedId, onViewPost]);
  useEffect(() => {
    if (selectedId) threadTitle.current?.focus({ preventScroll: true });
  }, [selectedId]);
  useEffect(() => {
    if (nextChangeAt === undefined) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const delay = nextChangeAt - Date.now() + 50;
      if (delay <= 0) void onOpen(controller.signal);
      else timer = setTimeout(schedule, Math.min(delay, 2_147_483_647));
    };
    schedule();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [nextChangeAt, onOpen]);

  async function save(fields: FormData, mediaIds: string[], body: BulletinBody) {
    if (overlay?.mode !== "edit") return false;
    const publishAt = fields.get("publishAt");
    const saved = await onAction("saveBulletinPost", {
      id: overlay.id,
      title: fields.get("title"),
      ...body,
      mediaIds,
      ...(isAdmin ? { publishAt, archiveAt: fields.get("archiveAt"), confirmationMode: fields.get("confirmationMode") } : {}),
      revision: original?.revision,
    }, original ? "Đã cập nhật bài đăng" : "Đã đăng bài");
    if (saved) {
      if (!readingId) setFeed((parseBulletinDate(publishAt) ?? 0) > Date.now() ? "scheduled" : "all");
      closeOverlay();
    }
    return saved;
  }

  function showPost(id: string) {
    setReadingId(id);
    window.scrollTo(0, 0);
  }

  function backToFeed() {
    setReadingId(undefined);
    onDismissLink();
    window.scrollTo(0, 0);
  }

  function composeFromFile(event: ChangeEvent<HTMLInputElement>, kind: BulletinMediaSelection["kind"]) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (files.length && !busy) setOverlay({ mode: "edit", id: uid(), selection: { files, kind } });
  }

  function postHeader(post: BulletinPostView) {
    return <PostHeader post={post} archived={archived}
      onEdit={() => setOverlay({ mode: "edit", id: post.id, original: post })}
      onChange={change => setOverlay({ mode: "postChange", change, original: post })}
    />;
  }

  function postActions(post: BulletinPostView, onDiscuss: () => void) {
    return <PostActions post={post} busy={busy} act={onAction}
      onLikes={() => setOverlay({ mode: "likes", id: post.id })}
      onDiscuss={onDiscuss} onShare={() => setOverlay({ mode: "share", original: post })} />;
  }

  return <div className="bulletin-board">
    <h1 className="bulletin-screen-title">{archived ? "Kho lưu trữ" : "Bảng tin"}</h1>
    {readingId && <Button className="bulletin-back" variant="secondary" onClick={backToFeed}>
      <ChevronLeft size={16} aria-hidden="true" /> {archived ? "Về kho lưu trữ" : "Về bảng tin"}
    </Button>}
    {readingId ? selected ? (
      <>
        <article className="panel bulletin-post bulletin-detail">
          {postHeader(selected)}
          <h2 className="bulletin-post-title" ref={threadTitle} tabIndex={-1}>{selected.title}</h2>
          {selected.content && <div className="bulletin-fulltext"><BulletinText {...selected} /></div>}
          <BulletinAttachments postId={selected.id} title={selected.title} files={selected.media} />
          {isAdmin && !archived && selected.archiveAt !== undefined && <p className="bulletin-note">
            <CalendarClock size={15} aria-hidden="true" /> Tự lưu trữ {bulletinClock.format(selected.archiveAt)} · Giờ Việt Nam
          </p>}
          {!archived && selected.published && postActions(selected, () => document.getElementById("bulletin-comment")?.focus())}
        </article>
        {(archived || selected.published) && <CommentThread key={selected.id} post={selected} me={me} busy={busy} act={onAction} readOnly={archived} />}
      </>
    ) : <section className="panel"><Empty title="Bài đăng không còn khả dụng" icon={Newspaper} /></section> : (
      <>
        {!archived && <>
          <div className="bulletin-compose" data-pet-avoid>
            <Avatar memberId={me.id} name={me.name} photoId={me.avatarId} />
            <Button className="bulletin-compose-start" disabled={busy} onClick={() => setOverlay({ mode: "edit", id: uid() })}>
              <Plus size={17} aria-hidden="true" /> Đăng bài
            </Button>
            <button className="bulletin-compose-media" type="button" disabled={busy} aria-label="Thêm ảnh" title="Thêm ảnh"
              onClick={() => quickPhoto.current?.click()}><ImagePlus size={20} aria-hidden="true" /></button>
            <button className="bulletin-compose-media" type="button" disabled={busy} aria-label="Thêm video" title="Thêm video"
              onClick={() => quickVideo.current?.click()}><Video size={20} aria-hidden="true" /></button>
            <button type="button" className="bulletin-compose-media" disabled={busy} aria-label="Thêm tài liệu" title="Thêm tài liệu"
              onClick={() => quickDocument.current?.click()}><FileText size={20} aria-hidden="true" /></button>
            <input ref={quickPhoto} type="file" accept="image/*" multiple hidden onChange={event => composeFromFile(event, "image")} />
            <input ref={quickVideo} type="file" accept={bulletinVideoAccept} multiple hidden onChange={event => composeFromFile(event, "video")} />
            <input ref={quickDocument} type="file" accept={bulletinDocumentAccept} multiple hidden onChange={event => composeFromFile(event, "document")} />
          </div>
          <div className="bulletin-feeds" aria-label="Lọc bảng tin" role="group">
            {feedTabs.filter(tab => tab.id !== "scheduled" || isAdmin).map(tab =>
              <button key={tab.id} type="button" aria-pressed={feed === tab.id} onClick={() => setFeed(tab.id)}>
                {tab.label}{tab.id === "scheduled" && scheduled.length > 0 ? ` · ${scheduled.length}` : ""}
              </button>
            )}
          </div>
        </>}
        {visible.length ? (
          <ul className="bulletin-list">
            {visible.map(post => <li key={post.id} className="bulletin-post">
              {postHeader(post)}
              <button className="bulletin-post-open" type="button" aria-label={`Xem bài đăng ${post.title}`} onClick={() => showPost(post.id)}>
                <strong className="bulletin-post-title">{post.title}</strong>
                {post.content && <span className="bulletin-preview" aria-hidden="true"><BulletinText {...post} preview /></span>}
                <span className="bulletin-read" aria-hidden="true">Xem thêm</span>
              </button>
              <BulletinAttachments postId={post.id} title={post.title} files={post.media} onOpen={() => showPost(post.id)} />
              {archived ? <span className="bulletin-archive-count">
                <MessageCircle size={15} aria-hidden="true" /> {post.comments.length} bình luận
              </span> : post.published && postActions(post, () => showPost(post.id))}
            </li>)}
          </ul>
        ) : <section className="panel"><Empty icon={Newspaper} title={
          archived ? "Chưa có bài đăng lưu trữ" : feed === "saved" ? "Bạn chưa lưu bài đăng nào" : feed === "liked" ? "Bạn chưa thích bài đăng nào" :
          feed === "scheduled" ? "Chưa có bài đăng đã hẹn" : "Chưa có bài đăng"
        } /></section>}
      </>
    )}
    {overlay?.mode === "share" && <SharePost post={overlay.original} onClose={closeOverlay} />}
    {overlay?.mode === "likes" && <Dialog title="Người đã thích" description={likedPost?.title} onClose={closeOverlay}>
      {likedPost?.likers?.length ? <ul className="bulletin-likers">
        {likedPost.likers.map(author => <li key={author.memberId}><Byline author={author} profileLink={false} /></li>)}
      </ul> : <p>{likedPost ? "Chưa có lượt thích" : "Bài đăng không còn khả dụng"}</p>}
    </Dialog>}
    {overlay?.mode === "edit" && <BulletinComposer key={overlay.id} postId={overlay.id} original={original}
      initialSelection={overlay.selection} isAdmin={isAdmin} busy={busy} onSave={save} onClose={closeOverlay} />}
    {overlay?.mode === "postChange" && (
      <Dialog title={archived && overlay.change === "delete" ? "Xóa bài đăng vĩnh viễn" : postChanges[overlay.change].title}
        onClose={closeOverlay} busy={busy}>
        <p>{overlay.change === "delete" ? <>Xóa “{overlay.original.title}” cùng tệp đính kèm, lượt thích và bình luận?</>
          : overlay.change === "archive" ? <>Chuyển “{overlay.original.title}” sang kho lưu trữ?</>
          : <>Đưa “{overlay.original.title}” trở lại bảng tin?</>}</p>
        <div className="form-footer">
          <Button variant="secondary" disabled={busy} onClick={closeOverlay}>Hủy</Button>
          <Button variant={overlay.change === "delete" ? "danger" : "primary"} disabled={busy} onClick={async () => {
            const { id, revision } = overlay.original;
            const { action, message } = postChanges[overlay.change];
            if (await onAction(action, { id, revision }, message)) {
              closeOverlay();
              if (readingId === id) backToFeed();
            }
          }}>{archived && overlay.change === "delete" ? "Xóa vĩnh viễn" : postChanges[overlay.change].confirm}</Button>
        </div>
      </Dialog>
    )}
  </div>;
}
