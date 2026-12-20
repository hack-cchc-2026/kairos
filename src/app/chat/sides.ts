import { roleLabels } from "@/shared/agents";

export const sides = {
  KAI: {
    icon: {
      light: "/agents/kai.png",
      dark: "/agents/kai-white.png",
      width: 252,
      height: 143,
    },
    wordmark: true,
    role: roleLabels.buyer,
  },
  Bob: {
    icon: { light: "/agents/bob.png", dark: null, width: 104, height: 104 },
    wordmark: false,
    role: roleLabels.supplier,
  },
} as const;
export type Agent = keyof typeof sides;
