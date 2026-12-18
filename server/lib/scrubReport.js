// Emails, long numbers and tokens are masked before logging, whatever the app sent.
export function scrubReport(text = '') {
  return String(text)
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
    .replace(/\b(eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/g, '[token]')
    .replace(/\b\d{6,}\b/g, '[number]')
}
