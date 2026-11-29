// Phone alerts (#129): the expert's WhatsApp number as the page checks it, the same rule as
// the server's (normalizePhone in functions/src/alertRules.ts). No Firebase calls here.

// +, then 8 to 15 digits, the first not 0, with spaces, dots, dashes and brackets dropped.
// null: not a number.
export function normalizePhone(text: string): string | null {
  const compact = text.trim().replace(/[\s().-]/g, '')
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null
}

// Why the number can not be saved, or null when it can. An empty box means no messages.
export function phoneProblem(text: string): string | null {
  if (text.trim() === '' || normalizePhone(text)) return null
  return 'Write your WhatsApp number with + and the country code, like +1 555 123 4567.'
}
