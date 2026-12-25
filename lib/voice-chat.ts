export const voiceChatEndpoint = "/api/games/chat/voice";
export const voiceChatCapacity = 6;

export type VoicePeer = { id: string; memberId: string; muted: boolean };
export type VoiceSignal =
  | { type: "offer" | "answer"; sdp: string }
  | { type: "ice"; candidate: RTCIceCandidateInit };
export type VoiceChatState = {
  peers: VoicePeer[];
  signals: { sequence: number; from: string; signal: VoiceSignal }[];
};
