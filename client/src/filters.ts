export const FILTER_CSS: Record<string, string> = {
  none: 'none',
  bw: 'grayscale(1)',
  warm: 'sepia(0.4) saturate(1.3)',
  cool: 'hue-rotate(15deg) saturate(1.1)',
  vivid: 'saturate(1.8) contrast(1.1)',
  fade: 'brightness(1.1) contrast(0.85) saturate(0.8)',
};

export interface OverlayStyle {
  x?: number; y?: number; sizePct?: number; color?: string;
}
