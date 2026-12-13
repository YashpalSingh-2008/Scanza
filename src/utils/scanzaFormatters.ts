import type {
  CurrencyCode,
  InventoryItem,
  OrderStatus,
  ServiceRequestStatus,
  TableStatus,
} from '../types/scanza';
import { encodeQrMatrix } from './qrEncoder.ts';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeHexColor(raw: string | undefined, fallback = '#0F172A'): string {
  const trimmed = (raw || '').trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

function escapeXmlText(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatMoney(amount: number, currency: CurrencyCode = 'INR', compact = false): string {
  const symbols: Record<CurrencyCode, string> = {
    INR: '₹',
    USD: '$',
    EUR: '€',
    GBP: '£',
  };
  if (compact && Math.abs(amount) >= 100000) {
    return `${symbols[currency]}${(amount / 100000).toFixed(2)}L`;
  }
  if (compact && Math.abs(amount) >= 1000) {
    return `${symbols[currency]}${(amount / 1000).toFixed(1)}k`;
  }
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function formatINR(amount: number, compact = false): string {
  return formatMoney(amount, 'INR', compact);
}

/**
 * Normalizes table inputs like "5", "05", "t-5", "T-05" -> "T-05"
 * while preserving named codes like "B-01", "P-01", "Takeaway".
 */
export function normalizeTableNumber(raw?: string | null, fallback = 'T-05'): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;
  if (/^takeaway$/i.test(trimmed)) return 'Takeaway';
  if (/^\d{1,2}$/.test(trimmed)) {
    return `T-${trimmed.padStart(2, '0')}`;
  }
  const match = trimmed.match(/^([a-zA-Z])-?(\d{1,2})$/);
  if (match) {
    return `${match[1].toUpperCase()}-${match[2].padStart(2, '0')}`;
  }
  return trimmed.slice(0, 14);
}

export function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export function formatTimeAgo(mins: number): string {
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function getOrderStatusLabel(status: OrderStatus): string {
  const map: Record<OrderStatus, string> = {
    new: 'New',
    accepted: 'Accepted',
    preparing: 'Preparing',
    ready: 'Ready',
    served: 'Served',
    completed: 'Completed',
    cancelled: 'Cancelled',
  };
  return map[status];
}

export function getCustomerOrderStageLabel(status: OrderStatus): string {
  const map: Record<OrderStatus, string> = {
    new: 'Order Received',
    accepted: 'Confirmed by Kitchen',
    preparing: 'Being Prepared',
    ready: 'Ready to Serve',
    served: 'Served at Table',
    completed: 'Completed & Paid',
    cancelled: 'Cancelled',
  };
  return map[status];
}

export function getTableStatusLabel(status: TableStatus): string {
  const map: Record<TableStatus, string> = {
    available: 'Available',
    occupied: 'Occupied',
    ordering: 'Ordering',
    preparing: 'Preparing',
    'food-ready': 'Food Ready',
    serving: 'Serving',
    served: 'Served',
    'bill-requested': 'Bill Requested',
    cleaning: 'Cleaning',
    reserved: 'Reserved',
  };
  return map[status];
}

export function getServiceRequestStatusLabel(status: ServiceRequestStatus): string {
  const map: Record<ServiceRequestStatus, string> = {
    pending: 'Pending',
    accepted: 'Accepted',
    in_progress: 'In Progress',
    completed: 'Completed',
  };
  return map[status];
}

export function getInventoryStatus(item: InventoryItem): 'out' | 'low' | 'healthy' {
  if (item.quantity <= 0) return 'out';
  if (item.quantity <= item.minStock) return 'low';
  return 'healthy';
}

export function isExpiringSoon(expiryDate: string): boolean {
  const exp = new Date(expiryDate).getTime();
  if (Number.isNaN(exp)) return false;
  const diffDays = (exp - Date.now()) / (1000 * 60 * 60 * 24);
  return diffDays <= 4;
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, \t, \r) and applies RFC 4180 quoting.
 */
export function sanitizeCsvCell(val: string | number): string {
  const raw = String(val ?? '');
  const formulaNeutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (
    formulaNeutralized.includes(',') ||
    formulaNeutralized.includes('"') ||
    formulaNeutralized.includes('\n') ||
    formulaNeutralized.includes('\r')
  ) {
    return `"${formulaNeutralized.replace(/"/g, '""')}"`;
  }
  return formulaNeutralized;
}

export function downloadCSV(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const csvContent = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildQrMatrix(payload: string): boolean[][] {
  return encodeQrMatrix(payload);
}

export function buildQrSvgMarkup(
  url: string,
  restaurantName: string,
  tableLabel: string,
  accentColor = '#0F172A'
): string {
  const matrix = buildQrMatrix(url);
  const safeAccent = sanitizeHexColor(accentColor, '#0F172A');
  const cell = 6;
  const quiet = 3 * cell;
  const pad = 16;
  const qrSize = matrix.length * cell;
  const width = qrSize + (pad + quiet) * 2;
  const height = width + 62;

  const rects: string[] = [];
  const start = pad + quiet;
  matrix.forEach((row, r) => {
    row.forEach((filled, c) => {
      if (filled) {
        rects.push(
          `<rect x="${start + c * cell}" y="${start + r * cell}" width="${cell}" height="${cell}" fill="${safeAccent}"/>`
        );
      }
    });
  });

  const safeName = escapeXmlText(restaurantName);
  const safeTable = escapeXmlText(tableLabel);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" rx="12" fill="#FFFFFF" stroke="#CBD5E1"/>
  ${rects.join('')}
  <text x="${width / 2}" y="${width + 20}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="700" fill="#0F172A">${safeName}</text>
  <text x="${width / 2}" y="${width + 40}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="11" font-weight="600" fill="#475569">SCANZA · ${safeTable}</text>
</svg>`;
}

export function downloadSvgFile(filename: string, svgMarkup: string): void {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadQrPng(filename: string, svgMarkup: string): void {
  const img = new Image();
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width * 2;
    canvas.height = img.height * 2;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(2, 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, img.width, img.height);
      ctx.drawImage(img, 0, 0);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}
