import { formatEnumLabel } from '../../lib/utils';

export function formatCategory(category: string): string {
  return category === 'HEALTH_SAFETY' ? 'Health & Safety' : formatEnumLabel(category);
}
