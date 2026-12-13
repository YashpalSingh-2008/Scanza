import { useMemo } from 'react';
import { buildQrMatrix, sanitizeHexColor } from '../../utils/scanzaFormatters';

export interface QrCodeSvgProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  quietZone?: number;
  label?: string;
}

/**
 * Declarative React SVG QR Code renderer powered by the ISO/IEC 18004 QR encoder.
 * Never injects raw SVG strings into the DOM and strictly validates hex colors.
 */
export function QrCodeSvg({
  value,
  size = 128,
  fgColor = '#0F172A',
  bgColor = '#FFFFFF',
  quietZone = 2,
  label = 'Table QR Code',
}: QrCodeSvgProps) {
  const matrix = useMemo(() => buildQrMatrix(value), [value]);
  const safeFg = sanitizeHexColor(fgColor, '#0F172A');
  const safeBg = sanitizeHexColor(bgColor, '#FFFFFF');
  const dim = matrix.length + quietZone * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${dim} ${dim}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      style={{ display: 'block', borderRadius: 10 }}
    >
      <rect width={dim} height={dim} fill={safeBg} />
      {matrix.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect
              key={`${r}-${c}`}
              x={c + quietZone}
              y={r + quietZone}
              width={1}
              height={1}
              fill={safeFg}
            />
          ) : null
        )
      )}
    </svg>
  );
}
