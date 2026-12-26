import QRCode from 'qrcode';

/** Drawn in the browser. The link never leaves this page. */
export function Qr({ text, label, width = 150 }: { text: string; label: string; width?: number }) {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules;
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
  return <svg role="img" aria-label={label} viewBox={`-4 -4 ${size + 8} ${size + 8}`} width={width} height={width} shapeRendering="crispEdges"><rect x="-4" y="-4" width={size + 8} height={size + 8} fill="#fff" /><path d={d} fill="#000" /></svg>;
}
