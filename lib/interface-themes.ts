export const defaultInterfaceTheme = "default";
export type InterfaceTheme = typeof defaultInterfaceTheme | `#${string}`;

export const interfaceThemes = [
  { value: defaultInterfaceTheme, color: "#315b46", label: "Xanh rêu mặc định" },
  { value: "#294e8d", color: "#294e8d", label: "Xanh đại dương" },
  { value: "#673fa0", color: "#673fa0", label: "Tím oải hương" },
  { value: "#a43b62", color: "#a43b62", label: "Hồng đất" },
  { value: "#a75b21", color: "#a75b21", label: "Nâu hổ phách" },
] as const;

export function parseInterfaceTheme(value: unknown): InterfaceTheme | undefined {
  if (value === defaultInterfaceTheme) return value;
  if (typeof value === "string" && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value)) {
    return `#${value.slice(1).toLowerCase()}`;
  }
}

export function resolveInterfaceTheme(value: unknown): InterfaceTheme {
  return parseInterfaceTheme(value) ?? defaultInterfaceTheme;
}

export function interfaceThemePalette(theme: InterfaceTheme) {
  const color = theme === defaultInterfaceTheme ? interfaceThemes[0].color : theme;
  const channels = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255);
  const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  // Keep white action labels readable even when the selected color is very light.
  const maxAccentLuminance = 0.14;
  if (luminance <= maxAccentLuminance) return { color, accent: color };
  const scale = maxAccentLuminance / luminance;
  const accent = linear.map(channel => {
    const scaled = channel * scale;
    const encoded = scaled <= 0.0031308 ? scaled * 12.92 : 1.055 * scaled ** (1 / 2.4) - 0.055;
    return Math.floor(255 * encoded).toString(16).padStart(2, "0");
  });
  return { color, accent: `#${accent.join("")}` };
}
