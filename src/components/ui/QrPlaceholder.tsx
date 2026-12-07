import React from 'react';

interface QrPlaceholderProps {
  value: string;
  size?: number;
}

export const QrPlaceholder: React.FC<QrPlaceholderProps> = ({ value, size = 148 }) => {
  const gridSize = 15;
  const cells: boolean[] = [];

  // Deterministic pseudo-QR matrix from string seed + standard finder squares
  let seed = 0;
  for (let i = 0; i < value.length; i++) {
    seed = (seed * 31 + value.charCodeAt(i)) % 9973;
  }

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const inTopLeft = r < 5 && c < 5;
      const inTopRight = r < 5 && c >= gridSize - 5;
      const inBottomLeft = r >= gridSize - 5 && c < 5;

      if (inTopLeft || inTopRight || inBottomLeft) {
        const lr = r < 5 ? r : r - (gridSize - 5);
        const lc = c < 5 ? c : c - (gridSize - 5);
        const isBorder = lr === 0 || lr === 4 || lc === 0 || lc === 4;
        const isCenter = lr === 2 && lc === 2;
        cells.push(isBorder || isCenter);
      } else {
        seed = (seed * 48271) % 2147483647;
        cells.push(seed % 2 === 0);
      }
    }
  }

  return (
    <div
      className="bg-white p-3 rounded-2xl inline-flex items-center justify-center border border-slate-200 shadow-sm"
      style={{ width: size, height: size }}
      aria-label={`QR preview for ${value}`}
    >
      <svg viewBox={`0 0 ${gridSize} ${gridSize}`} className="w-full h-full">
        {cells.map((filled, idx) => {
          if (!filled) return null;
          const x = idx % gridSize;
          const y = Math.floor(idx / gridSize);
          return (
            <rect
              key={idx}
              x={x + 0.08}
              y={y + 0.08}
              width={0.84}
              height={0.84}
              rx={0.18}
              fill="#060D1E"
            />
          );
        })}
      </svg>
    </div>
  );
};
