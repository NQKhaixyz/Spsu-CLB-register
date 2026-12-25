import { isRetiredGame } from "./games-availability";
import { kitchenCards, kitchenCoolAmount, kitchenDrawLimit, kitchenHeatLimit, kitchenLaps } from "./cat-kitchen";
import { animalDuelBurstDamage, animalDuelCapacity, animalDuelLives, animalDuelMaxRounds, animalDuelRoundMs } from "./animal-duel";
import { meoNoGoal, meoNoLaps, meoNoTurnMs } from "./meo-no";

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
  "bep-meo": {
    title: "Bếp Mèo", min: 2, max: 5, accent: "honey", cover: "50% 50%", symbol: "🍲",
    image: "/games/covers/bep-meo.webp", genre: "Rút thẻ", detail: "Canh nhiệt bếp",
    description: "Rút thẻ nguyên liệu, canh nhiệt bếp chung và bày được nhiều món nhất.",
    rules: [
      `Mỗi lượt rút tối đa ${kitchenDrawLimit} thẻ. Rau thêm ${kitchenCards.greens.portions} phần, nấm ${kitchenCards.mushroom.portions} phần và ớt ${kitchenCards.chili.portions} phần. Rau và nấm tăng 1 nhiệt, ớt tăng 3 nhiệt, đá giảm 2 nhiệt.`,
      `Cả bàn dùng chung một bếp. Bạn có thể làm mát ${kitchenCoolAmount} nhiệt một lần mỗi lượt. Chạm ${kitchenHeatLimit} nhiệt thì cháy hết phần chưa bày trong lượt và nhiệt về 0.`,
      `Bày món để ghi điểm và hạ 1 nhiệt. Bếp tự bày sau thẻ thứ ${kitchenDrawLimit} hoặc khi hết giờ. Qua ${kitchenLaps} vòng, ai bày nhiều phần nhất sẽ thắng.`,
    ],
  },
  "meo-no": {
    title: "Mèo Nổ", min: 2, max: 5, accent: "honey", cover: "50% 50%", symbol: "🍿",
    genre: "Rút thẻ", detail: "Chốt giỏ trước khi nổ lan",
    description: "Rút bài lấy bắp hoặc chốt giỏ để giữ điểm. Rút trúng thẻ Nổ là giỏ của hai người cùng mất bắp!",
    rules: [
      `Mỗi lượt có ${meoNoTurnMs / 1000} giây để rút một thẻ hoặc chốt giỏ. Bắp vàng thêm 2 bắp, bắp bơ thêm 3, mưa bắp thêm 1 vào giỏ của mỗi người.`,
      "Nổ lan trái hoặc phải làm mất bắp trong giỏ mở của bạn và người ngồi ngay phía đó. Bắp đã chốt được tính vào điểm.",
      `Ai chốt được ${meoNoGoal} bắp trước thì thắng. Hết bài hoặc hết ${meoNoLaps} vòng, so số bắp đã chốt.`,
    ],
  },
  "dau-thu": {
    title: "Đấu thú", min: 2, max: 5, accent: "peach", cover: "50% 50%", symbol: "🐱",
    genre: "Đấu thẻ", detail: "Nạp hạt và chọn đòn",
    description: "Chọn thẻ nạp hạt, chắn hoặc bắn hạt. Cả bàn cùng lật thẻ vào cuối vòng.",
    rules: [
      `Mỗi con thú có ${animalDuelLives} tim. Bạn có ${animalDuelRoundMs / 1000} giây để chọn một thẻ. Lựa chọn được giữ kín đến khi mọi người đã chọn hoặc hết giờ.`,
      "Nạp thêm một hạt, dùng một hạt để bắn vào một đối thủ, hoặc chắn để đỡ một điểm mất tim trong vòng này.",
      `Khi đủ ${animalDuelCapacity} hạt, dùng Bắn dồn để tiêu hết hạt và làm mỗi đối thủ mất tối đa ${animalDuelBurstDamage} tim. Các thẻ có hiệu lực đồng thời.`,
      `Con thú trụ cuối thắng. Nếu hết ${animalDuelMaxRounds} vòng, so số tim còn lại rồi đến số hạt.`,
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
export const supportsPartyBot = (game: PartyGame) =>
  game === "noi-tu" || game === "bep-meo" || game === "meo-no" || game === "dau-thu" || game === "meo-san-ca";
export const partyGameIds = (Object.keys(partyGameInfo) as PartyGame[]).filter(game => !isRetiredGame(game));
export const isPartyGame = (value: unknown): value is PartyGame =>
  typeof value === "string" && Object.hasOwn(partyGameInfo, value);
