// Bharath Reports brand theme for Mantine.
//
// Brand palette (HANDOVER.md §2): deep plum ink #1F0A0D, dusty mauve #8E767C,
// plum-grey #5D494E, soft borders #C4B9BC, pale mauve surface #F1ECEE, warm
// white background #FAF8FA. Large rounded cards, spacious layout, soft
// borders, minimal shadows. No bright blues or neon medical greens.
import { createTheme, type MantineColorsTuple, rem } from "@mantine/core";

export const BRAND = {
  ink: "#1F0A0D",
  plum: "#5D494E",
  mauve: "#8E767C",
  line: "#D9CFD2",
  border: "#C4B9BC",
  surface: "#F1ECEE",
  background: "#FAF8FA",
} as const;

export const plumPalette: MantineColorsTuple = [
  BRAND.background, // 0 warm white
  BRAND.surface, // 1 pale mauve
  "#E8E0E3", // 2
  "#DDD2D6", // 3
  BRAND.border, // 4 soft mauve-grey
  "#A8989D", // 5
  BRAND.mauve, // 6 dusty mauve
  BRAND.plum, // 7 plum-grey
  "#3E2E33", // 8
  BRAND.ink, // 9 deep plum
];

export const brandTheme = createTheme({
  primaryColor: "plum",
  colors: { plum: plumPalette },
  fontFamily:
    '"Avenir Next", Avenir, "Segoe UI", system-ui, -apple-system, sans-serif',
  headings: {
    fontFamily:
      'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif',
    fontWeight: "600",
  },
  defaultRadius: "lg",
  black: BRAND.ink,
  white: "#FFFFFF",
  primaryShade: { light: 7, dark: 6 },
  components: {
    // 44px minimum touch targets for the authenticated product (reuse plan §7.1).
    Button: {
      defaultProps: { radius: "lg" },
      styles: { root: { minHeight: rem(44) } },
    },
    ActionIcon: {
      defaultProps: { radius: "lg", variant: "subtle", color: "plum" },
      styles: { root: { minHeight: rem(44), minWidth: rem(44) } },
    },
    TextInput: {
      defaultProps: { radius: "lg" },
    },
    NumberInput: {
      defaultProps: { radius: "lg" },
    },
    Select: {
      defaultProps: { radius: "lg" },
    },
    Textarea: {
      defaultProps: { radius: "lg" },
    },
    DateInput: {
      defaultProps: { radius: "lg" },
    },
    Checkbox: {
      defaultProps: { radius: "sm" },
    },
    Card: {
      defaultProps: { radius: "lg" },
      styles: {
        root: {
          border: `1px solid ${BRAND.border}`,
          boxShadow: "0 1px 2px rgb(31 10 13 / 0.06)",
        },
      },
    },
    Paper: {
      defaultProps: { radius: "lg" },
    },
  },
});
