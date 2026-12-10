import { isRetiredGame } from "./games-availability";

export const partyGameInfo = {
  "ma-soi": {
    title: "Ma sói", min: 4, max: 20, accent: "lavender", cover: "0% 0%", symbol: "🐺",
    genre: "Suy luận", detail: "Ngày và đêm",
    description: "Giữ bí mật vai trò và cùng ngôi làng tìm ra phe Sói.",
    rules: [
      "Ban đêm, Sói chọn một người rời ván, còn Tiên tri được soi phe của một người.",
      "Ban ngày, cả làng thảo luận rồi bỏ phiếu. Hòa phiếu thì cả làng đi tiếp.",
      "Làng thắng khi tìm hết Sói. Sói thắng khi số Sói còn lại bằng hoặc nhiều hơn số người phe Làng. Ván hòa sau tám vòng.",
    ],
  },
  "gian-diep": {
    title: "Ai là gián điệp?", min: 3, max: 8, accent: "sky", cover: "100% 0%", symbol: "🔎",
    genre: "Suy luận", detail: "Từ khóa bí mật",
    description: "Đưa gợi ý về từ khóa của mình và tìm người nhận một từ khác.",
    rules: [
      "Mỗi người nhận một từ bí mật. Một người nhận từ khác nhưng có liên quan.",
      "Gửi một gợi ý ngắn, giữ kín từ khóa rồi bỏ phiếu cho người bạn nghi ngờ.",
      "Cả nhóm thắng nếu gián điệp có nhiều phiếu nhất. Nếu hòa phiếu hoặc chọn nhầm người, gián điệp thắng.",
    ],
  },
  "noi-tu": {
    title: "Nối từ", min: 2, max: 6, accent: "mint", cover: "0% 100%", symbol: "🔤",
    genre: "Tiếng Việt", detail: "Nối đúng tiếng",
    description: "Nối cụm hai tiếng theo lượt, từ tiếng cuối của cụm trước.",
    rules: [
      "Ví dụ, nối “học sinh” thành “sinh viên”. Mỗi cụm có hai tiếng và chỉ được dùng một lần.",
      "Bạn có 35 giây mỗi lượt. Bỏ lượt hoặc hết giờ thì rời vòng chơi.",
      "Người trụ cuối hoặc đưa ra cụm làm hết đường nối sẽ thắng.",
      "Ở phòng có cược, mỗi người góp hạt dẻ khi bắt đầu. Người thắng nhận cả quỹ. Nếu hòa, mỗi người nhận lại phần đã cược.",
    ],
  },
  "meo-san-ca": {
    title: "Mèo săn cá", min: 2, max: 5, accent: "honey", cover: "100% 100%", symbol: "🐟",
    genre: "Rút bài", detail: "Cất cá hoặc rút tiếp",
    description: "Rút thẻ bắt cá rồi quyết định cất vào giỏ hay thử vận may thêm một lần.",
    rules: [
      "Thẻ cá cho 1, 2 hoặc 3 cá. Bạn có thể cất cá sau bất kỳ lần rút thành công nào.",
      "Thẻ Sóng lớn cuốn đi số cá vừa bắt trong lượt. Sau ba lần rút cá hoặc khi hết giờ, cá tự vào giỏ.",
      "Sau ba vòng, ai cất nhiều cá nhất sẽ thắng. Các giỏ bằng nhau cùng dẫn đầu.",
    ],
  },
} as const;

export type PartyGame = keyof typeof partyGameInfo;
export const NOI_TU_MAX_STAKE = Math.floor(Number.MAX_SAFE_INTEGER / (100 * partyGameInfo["noi-tu"].max));
export const partyBotId = "bot:party-practice";
export const supportsPartyBot = (game: PartyGame) => game === "noi-tu" || game === "meo-san-ca";
export const partyGameIds = (Object.keys(partyGameInfo) as PartyGame[]).filter(game => !isRetiredGame(game));
export const isPartyGame = (value: unknown): value is PartyGame =>
  typeof value === "string" && Object.hasOwn(partyGameInfo, value);
