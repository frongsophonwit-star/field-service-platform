import { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label: string;
  fgColor?: string;
  bgColor?: string;
  className?: string;
}

/**
 * Pure synchronous ISO/IEC 18004 QR Code rendered as safe React SVG elements
 * (no external network requests, no raw HTML injection, crisp in A4 print PDFs).
 */
export function QrCodeSvg({
  value,
  size = 112,
  label,
  fgColor = '#0B1F3A',
  bgColor = '#FFFFFF',
  className = '',
}: QrCodeSvgProps) {
  const { moduleCount, cells } = useMemo(() => {
    const qr = QRCode.create(value || 'https://line.me', {
      errorCorrectionLevel: 'M',
    });
    const count = qr.modules.size;
    const activeCells: { x: number; y: number }[] = [];
    for (let y = 0; y < count; y += 1) {
      for (let x = 0; x < count; x += 1) {
        if (qr.modules.get(y, x)) {
          activeCells.push({ x, y });
        }
      }
    }
    return { moduleCount: count, cells: activeCells };
  }, [value]);

  const quietZone = 2;
  const viewBoxSize = moduleCount + quietZone * 2;

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill={bgColor} />
      {cells.map((c) => (
        <rect
          key={`${c.x}-${c.y}`}
          x={c.x + quietZone}
          y={c.y + quietZone}
          width={1}
          height={1}
          fill={fgColor}
        />
      ))}
    </svg>
  );
}

export function buildQrSvgString(
  value: string,
  size: number = 96,
  fgColor: string = '#0B1F3A',
  bgColor: string = '#FFFFFF'
): string {
  const qr = QRCode.create(value || 'https://line.me', {
    errorCorrectionLevel: 'M',
  });
  const count = qr.modules.size;
  const quiet = 2;
  const vb = count + quiet * 2;
  const rects: string[] = [];
  for (let y = 0; y < count; y += 1) {
    for (let x = 0; x < count; x += 1) {
      if (qr.modules.get(y, x)) {
        rects.push(`<rect x="${x + quiet}" y="${y + quiet}" width="1" height="1" fill="${fgColor}"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${vb} ${vb}" shape-rendering="crispEdges"><rect width="${vb}" height="${vb}" fill="${bgColor}"/>${rects.join('')}</svg>`;
}
