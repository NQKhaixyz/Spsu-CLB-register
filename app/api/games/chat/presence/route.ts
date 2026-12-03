import { getNativeUserWithRoster, markWorkspaceSessionSeen } from "../../../../../lib/native-auth";
import { AuthError } from "../../../../../lib/password";
import { verifyOrigin } from "../../../../../lib/photo-upload";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    if (!await getNativeUserWithRoster(request)) return new Response(null, { status: 401, headers });
    await markWorkspaceSessionSeen(request);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    if (error instanceof AuthError) return new Response(null, { status: error.status, headers });
    console.error("game-chat:presence", error);
    return new Response(null, { status: 503, headers });
  }
}
