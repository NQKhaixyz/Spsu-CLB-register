export const cityStartingCash = 1800;
export const citySalary = 160;
export const cityRounds = 12;
export const cityUpgradeCap = 2;
export const cityDistricts = {
  river: { name: "Ven sông", color: "#237d6c", soft: "#e2f3e9" },
  market: { name: "Phố chợ", color: "#ac4d35", soft: "#f8e6d8" },
  art: { name: "Phố nghệ thuật", color: "#6c5596", soft: "#eee7f6" },
  canal: { name: "Bờ kênh", color: "#275e93", soft: "#e1ecf6" },
} as const;
export type CityDistrict = keyof typeof cityDistricts;
export type CityDeck = "news" | "neighbors";
export type CityLot = { kind: "lot"; name: string; district: CityDistrict; price: number; rent: number; upgrade: number };
export type CityTransit = { kind: "transit"; name: string; price: number; rent: number };
export type CityProperty = CityLot | CityTransit;
export type CitySpace = CityProperty | { kind: "start"; name: string } | { kind: "fee" | "park"; name: string; amount: number } |
  { kind: CityDeck; name: string };

const lot = (name: string, district: CityDistrict, price: number, rent: number, upgrade: number): CityLot =>
  ({ kind: "lot", name, district, price, rent, upgrade });
export const cityBoard: readonly CitySpace[] = [
  { kind: "start", name: "Cổng Phố" },
  lot("Tiệm Mộc", "river", 110, 15, 65),
  { kind: "news", name: "Tin Phố" },
  lot("Xưởng Gốm", "river", 130, 19, 65),
  { kind: "transit", name: "Ga Xe Điện", price: 195, rent: 32 },
  lot("Bến Hoa", "river", 145, 22, 65),
  { kind: "fee", name: "Phí Vệ Sinh", amount: 65 },
  lot("Cà Phê Hẻm", "market", 160, 24, 85),
  { kind: "neighbors", name: "Phố Mình" },
  lot("Chợ Mái Ngói", "market", 180, 29, 85),
  lot("Hàng Vải", "market", 190, 31, 85),
  { kind: "news", name: "Tin Phố" },
  { kind: "park", name: "Công Viên Sen", amount: 45 },
  lot("Rạp Chiếu", "art", 210, 34, 105),
  { kind: "neighbors", name: "Phố Mình" },
  lot("Nhà In", "art", 225, 37, 105),
  { kind: "transit", name: "Bến Phà", price: 195, rent: 32 },
  lot("Sân Khấu", "art", 245, 43, 105),
  { kind: "fee", name: "Phí Hạ Tầng", amount: 95 },
  lot("Cầu Vòm", "canal", 255, 46, 125),
  { kind: "news", name: "Tin Phố" },
  lot("Vườn Mưa", "canal", 280, 51, 125),
  lot("Bến Đèn", "canal", 305, 58, 125),
  { kind: "neighbors", name: "Phố Mình" },
];

export const cityIsProperty = (space: CitySpace): space is CityProperty => space.kind === "lot" || space.kind === "transit";

type CardEffect =
  | { kind: "credit" | "fee" | "perLot" | "perUpgrade"; amount: number }
  | { kind: "move"; target: number };
type CityCard = { title: string; description: string; effect: CardEffect };

export const cityCards: Record<CityDeck, CityCard[]> = {
  news: [
    { title: "Đêm Hoa Đăng", description: "Phố mở hội bên bờ kênh. Nhận 105 tiền phố", effect: { kind: "credit", amount: 105 } },
    { title: "Đường Ngập Sau Mưa", description: "Góp 70 tiền phố để dọn đường và khơi thông cống", effect: { kind: "fee", amount: 70 } },
    { title: "Chuyến Tàu Đầu Ngày", description: "Đi tới Ga Xe Điện và xử lý ô này. Qua Cổng Phố vẫn nhận lương", effect: { kind: "move", target: 4 } },
    { title: "Quỹ Sửa Mái", description: "Trả 25 tiền phố cho mỗi tầng đã xây trên các lô của bạn", effect: { kind: "perUpgrade", amount: 25 } },
    { title: "Phiên Chợ Khuya", description: "Nhận 90 tiền phố từ phiên chợ kéo dài tới tối", effect: { kind: "credit", amount: 90 } },
    { title: "Thay Đèn Ven Kênh", description: "Đóng 55 tiền phố cho đợt thay đèn đường", effect: { kind: "fee", amount: 55 } },
    { title: "Tranh Trên Phố", description: "Đi tới Sân Khấu và xử lý ô này. Qua Cổng Phố vẫn nhận lương", effect: { kind: "move", target: 17 } },
    { title: "Tuần Lễ Cửa Hàng", description: "Nhận 25 tiền phố cho mỗi tài sản đang sở hữu", effect: { kind: "perLot", amount: 25 } },
  ],
  neighbors: [
    { title: "Bữa Sáng Chung", description: "Hàng xóm gửi phần chia quỹ phiên hàng sáng. Nhận 65 tiền phố", effect: { kind: "credit", amount: 65 } },
    { title: "Góc Đọc Sách", description: "Góp 40 tiền phố cho tủ sách của khu phố", effect: { kind: "fee", amount: 40 } },
    { title: "Hẹn Ở Hồ Sen", description: "Đi tới Công Viên Sen và nhận thưởng ở ô này. Qua Cổng Phố vẫn nhận lương", effect: { kind: "move", target: 12 } },
    { title: "Hợp Tác Cửa Tiệm", description: "Nhận 20 tiền phố cho mỗi tài sản của bạn", effect: { kind: "perLot", amount: 20 } },
    { title: "Rổ Quà Hàng Xóm", description: "Nhận 80 tiền phố từ phần thu của phiên hàng thiện nguyện", effect: { kind: "credit", amount: 80 } },
    { title: "Quỹ Cây Xanh", description: "Góp 35 tiền phố để trồng thêm cây ven đường", effect: { kind: "fee", amount: 35 } },
    { title: "Thuyền Qua Kênh", description: "Đi tới Bến Phà và xử lý ô này. Qua Cổng Phố vẫn nhận lương", effect: { kind: "move", target: 16 } },
    { title: "Ngày Sửa Hiên Nhà", description: "Trả 15 tiền phố cho mỗi tầng đã xây trên các lô của bạn", effect: { kind: "perUpgrade", amount: 15 } },
  ],
};
