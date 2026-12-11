export const kitchenLaps = 3;
export const kitchenDrawLimit = 3;
export const kitchenHeatLimit = 6;
export const kitchenCoolAmount = 2;

export const kitchenCards = {
  greens: { name: "Rau xanh", icon: "🥬", portions: 1, heat: 1, copies: 12 },
  mushroom: { name: "Nấm rừng", icon: "🍄", portions: 2, heat: 1, copies: 9 },
  chili: { name: "Ớt đỏ", icon: "🌶️", portions: 4, heat: 3, copies: 7 },
  ice: { name: "Đá mát", icon: "🧊", portions: 0, heat: -2, copies: 5 },
} as const;

export type KitchenCard = keyof typeof kitchenCards;
