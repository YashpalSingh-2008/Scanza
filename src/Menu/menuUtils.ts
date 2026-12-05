import type { MenuItem, SelectedCustomization, SpiceLevel } from '../types/scanza';

export function isMenuItemWithinSchedule(item: MenuItem, now = new Date()): boolean {
  const sched = item.availabilitySchedule;
  if (!sched || !sched.enabled) return true;
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (sched.startTime && sched.endTime) {
    if (sched.startTime <= sched.endTime) {
      return hhmm >= sched.startTime && hhmm <= sched.endTime;
    }
    return hhmm >= sched.startTime || hhmm <= sched.endTime;
  }
  return true;
}

export function formatMenuPrice(amount: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `₹${formatted}`;
}

export function buildCartKey(
  itemId: string,
  customizations: SelectedCustomization[],
  instructions?: string
): string {
  const optionSignature = customizations
    .map((c) => `${c.groupId}:${c.optionId}`)
    .sort()
    .join('|');
  const noteSignature = (instructions || '').trim().toLowerCase();
  return `${itemId}__${optionSignature}__${noteSignature}`;
}

export function getSpiceLabel(level?: SpiceLevel): string | null {
  if (!level || level === 'none') return null;
  if (level === 'mild') return 'Mild';
  if (level === 'medium') return 'Medium Spice';
  if (level === 'hot') return 'Spicy';
  return 'Extra Spicy';
}
