export const CATEGORY_COLORS = ['#569cd6', '#4ec9b0', '#ce9178', '#c586c0', '#dcdcaa', '#4fc1ff', '#d16969', '#b5cea8']

export function nextCategoryColor(current: string): string {
  return CATEGORY_COLORS[(CATEGORY_COLORS.indexOf(current) + 1) % CATEGORY_COLORS.length]
}
