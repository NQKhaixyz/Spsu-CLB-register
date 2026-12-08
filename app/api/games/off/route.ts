export function GET() {
  return Response.json({ error: "Trò chơi off đã đóng." }, {
    status: 410, headers: { "Cache-Control": "no-store" },
  });
}

export function POST() {
  return GET();
}
