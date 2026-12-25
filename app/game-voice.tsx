"use client";

import { Headphones, Mic, MicOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Member } from "../lib/club";
import { voiceChatEndpoint, type VoiceChatState, type VoicePeer, type VoiceSignal } from "../lib/voice-chat";
import { MemberName } from "./member-identity";
import { Button } from "./ui";

type Connection = { pc: RTCPeerConnection; audio: HTMLAudioElement; pendingIce: RTCIceCandidateInit[]; playbackBlocked: boolean };
type Participant = VoicePeer & { connection: RTCPeerConnectionState; playbackBlocked: boolean };
type Session = {
  id: string; mic: MediaStream; controller: AbortController;
  connections: Map<string, Connection>; peers: VoicePeer[]; after: number; timer?: number;
  muteRequest?: Promise<unknown>;
};

class VoiceRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(query: string, body?: object, options?: { keepalive?: boolean; signal?: AbortSignal }): Promise<T> {
  const response = await fetch(`${voiceChatEndpoint}${query}`, {
    ...options, cache: "no-store", method: body ? "POST" : "GET",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new VoiceRequestError(result.error || "Chưa kết nối được phòng thoại.", response.status);
  return result as T;
}

function playAudio(connection: Connection, refresh: () => void) {
  return connection.audio.play().then(() => {
    connection.playbackBlocked = false;
    refresh();
  }, () => {
    connection.playbackBlocked = true;
    refresh();
  });
}

function closeConnection({ pc, audio }: Connection) {
  pc.close();
  audio.pause();
  audio.srcObject = null;
}

function leaveSession(session: Session) {
  session.controller.abort();
  window.clearTimeout(session.timer);
  session.mic.getTracks().forEach(track => track.stop());
  session.connections.forEach(closeConnection);
  session.connections.clear();
  void request("", { action: "leave", peerId: session.id }, { keepalive: true }).catch(() => {});
}

function send(session: Session, to: string, signal: VoiceSignal) {
  return request("", { action: "signal", peerId: session.id, to, signal }, { signal: session.controller.signal });
}

async function connect(session: Session, remote: string, refresh: () => void) {
  if (session.controller.signal.aborted) return;
  const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
  const audio = new Audio();
  audio.autoplay = true;
  const connection: Connection = { pc, audio, pendingIce: [], playbackBlocked: false };
  session.connections.set(remote, connection);
  pc.onconnectionstatechange = refresh;
  pc.ontrack = event => {
    audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
    void playAudio(connection, refresh);
  };
  pc.onicecandidate = ({ candidate }) => {
    if (candidate?.candidate) void send(session, remote, { type: "ice", candidate: candidate.toJSON() }).catch(() => {});
  };
  for (const track of session.mic.getAudioTracks()) pc.addTrack(track, session.mic);
  // Pick one offerer even when both members discover each other at once.
  if (session.id < remote) {
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (offer.sdp) await send(session, remote, { type: "offer", sdp: offer.sdp });
    } catch (error) {
      closeConnection(connection);
      session.connections.delete(remote);
      throw error;
    }
  }
}

async function receive(session: Session, from: string, signal: VoiceSignal) {
  const connection = session.connections.get(from);
  if (!connection) return;
  const { pc, pendingIce } = connection;
  if (signal.type === "ice") {
    if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
    else pendingIce.push(signal.candidate);
    return;
  }
  if (signal.type === "answer" && pc.signalingState !== "have-local-offer") return;
  await pc.setRemoteDescription(signal);
  for (const candidate of pendingIce.splice(0)) await pc.addIceCandidate(candidate).catch(() => {});
  if (signal.type === "offer") {
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    if (answer.sdp) await send(session, from, { type: "answer", sdp: answer.sdp });
  }
}

export function useGameVoice() {
  const current = useRef<Session | undefined>(undefined);
  const attempt = useRef(0);
  const [status, setStatus] = useState<"idle" | "joining" | "joined">("idle");
  const [muted, setMuted] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [error, setError] = useState("");

  const dispose = useCallback(() => {
    attempt.current++;
    const session = current.current;
    current.current = undefined;
    if (session) leaveSession(session);
  }, []);

  const leave = useCallback(() => {
    dispose();
    setStatus("idle");
    setParticipants([]);
    setMuted(false);
    setError("");
  }, [dispose]);

  useEffect(() => {
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      dispose();
    };
  }, [dispose, leave]);

  function refresh(session: Session) {
    if (current.current !== session) return;
    setParticipants(session.peers.filter(peer => peer.id !== session.id).map(peer => {
      const connection = session.connections.get(peer.id);
      return { ...peer, connection: connection?.pc.connectionState ?? "new", playbackBlocked: !!connection?.playbackBlocked };
    }));
  }

  async function poll(session: Session) {
    try {
      const query = new URLSearchParams({ peer: session.id, after: String(session.after) });
      const state = await request<VoiceChatState>(`?${query}`, undefined, { signal: session.controller.signal });
      if (current.current !== session) return;
      session.peers = state.peers;
      const remote = new Set(state.peers.filter(peer => peer.id !== session.id).map(peer => peer.id));
      for (const [id, connection] of session.connections) if (!remote.has(id)) {
        closeConnection(connection);
        session.connections.delete(id);
      }
      for (const id of remote) if (!session.connections.has(id)) await connect(session, id, () => refresh(session));
      for (const { sequence, from, signal } of state.signals) {
        if (current.current !== session) return;
        session.after = sequence;
        try { await receive(session, from, signal); }
        catch (failure) { if (signal.type !== "ice") throw failure; }
      }
      refresh(session);
      if (current.current === session) setError("");
    } catch (failure) {
      if (current.current !== session) return;
      if (failure instanceof VoiceRequestError && [401, 403, 410].includes(failure.status)) {
        leave();
        setError(failure.message);
      } else setError("Đang thử kết nối lại phòng thoại…");
    } finally {
      if (current.current === session) session.timer = window.setTimeout(() => void poll(session), session.peers.length > 1 ? 1_500 : 2_500);
    }
  }

  async function join() {
    if (status !== "idle") return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
      setError("Trình duyệt này chưa hỗ trợ thoại trực tiếp.");
      return;
    }
    const mine = ++attempt.current;
    setStatus("joining");
    setError("");
    let mic: MediaStream | undefined;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (mine !== attempt.current) { mic.getTracks().forEach(track => track.stop()); return; }
      const { peerId } = await request<{ peerId: string }>("", { action: "join" });
      const session: Session = { id: peerId, mic, controller: new AbortController(), connections: new Map(), peers: [], after: 0 };
      if (mine !== attempt.current) { leaveSession(session); return; }
      current.current = session;
      setStatus("joined");
      mic.getAudioTracks()[0]?.addEventListener("ended", () => {
        if (current.current === session) { leave(); setError("Mic đã ngắt kết nối."); }
      }, { once: true });
      void poll(session);
    } catch (failure) {
      mic?.getTracks().forEach(track => track.stop());
      if (mine !== attempt.current) return;
      setStatus("idle");
      setError(failure instanceof VoiceRequestError ? failure.message : "Không mở được mic. Kiểm tra quyền truy cập mic của trình duyệt.");
    }
  }

  function toggleMic() {
    const session = current.current;
    if (!session) return;
    const next = !!session.mic.getAudioTracks()[0]?.enabled;
    for (const track of session.mic.getAudioTracks()) track.enabled = !next;
    setMuted(next);
    session.muteRequest = (session.muteRequest ?? Promise.resolve()).then(() =>
      request("", { action: "mute", peerId: session.id, muted: next }, { signal: session.controller.signal })).catch(() => {});
  }

  function resumeAudio() {
    const session = current.current;
    if (session) for (const connection of session.connections.values()) {
      if (connection.playbackBlocked) void playAudio(connection, () => refresh(session));
    }
  }

  return { status, muted, participants, error, join, leave, toggleMic, resumeAudio };
}

export function GameVoicePanel({ voice, members }: {
  voice: ReturnType<typeof useGameVoice>; members: readonly Pick<Member, "id" | "name">[];
}) {
  const joined = voice.status === "joined";
  const MicIcon = voice.muted ? MicOff : Mic;
  return <section className="gc-voice" aria-label="Thoại nhóm">
    <div className="gc-voice-bar">
      <strong><Headphones size={17} aria-hidden="true" /> {joined ? `Thoại · ${voice.participants.length + 1} người` : "Thoại nhóm"}</strong>
      {joined ? <>
        <Button variant="secondary" onClick={voice.toggleMic}><MicIcon size={15} aria-hidden="true" /> {voice.muted ? "Bật mic" : "Tắt mic"}</Button>
        <Button variant="secondary" onClick={voice.leave}>Rời thoại</Button>
      </> : <Button variant="secondary" disabled={voice.status === "joining"} onClick={voice.join}>
        {voice.status === "joining" ? "Đang tham gia…" : "Tham gia thoại"}
      </Button>}
    </div>
    {joined && voice.participants.length > 0 && <ul className="gc-voice-members" aria-label="Thành viên trong phòng thoại">
      {voice.participants.map(peer => <li key={peer.id} data-connection={peer.connection}>
        <MemberName memberId={peer.memberId} name={members.find(member => member.id === peer.memberId)?.name ?? "Thành viên"} />
        <small>{peer.connection === "connected" ? peer.muted ? "Đã tắt mic" : "Đã kết nối" :
          peer.connection === "failed" || peer.connection === "disconnected" ? "Mất kết nối" : "Đang kết nối"}</small>
      </li>)}
    </ul>}
    {joined && voice.participants.some(peer => peer.playbackBlocked) &&
      <Button variant="secondary" onClick={voice.resumeAudio}>Bật tiếng</Button>}
    {voice.error && <p className="gc-error" role="status">{voice.error}</p>}
  </section>;
}
