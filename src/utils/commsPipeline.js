/**
 * Omnichannel Communications Pipeline Utilities
 * Provides sanitized phone formatting, universal WhatsApp links,
 * resilient package URL mapping, and luxury HTML email templates.
 */

export const formatDateDisplay = (dateStr) => {
  if (!dateStr) return '—'
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/**
 * Known package IDs mapping for canonical fallback resolution.
 */
export const KNOWN_DESTINATION_MAP = [
  { keywords: ['kashmir', 'dal lake', 'srinagar', 'gulmarg'], id: 'PKG-KASHMIR-01', name: 'Kashmir Valley & Dal Lake Paradise' },
  { keywords: ['swiss', 'alps', 'switzerland', 'matterhorn', 'zermatt'], id: 'PKG-SWISS-ALPS-01', name: 'Swiss Alpine Luxury' },
  { keywords: ['greece', 'santorini', 'mykonos', 'athens'], id: 'PKG-GREECE-01', name: 'Greece Odyssey & Santorini Sunset' },
  { keywords: ['safari', 'kenya', 'masai mara', 'africa'], id: 'PKG-SAFARI-01', name: 'Kenya Wildlife Safari & Masai Mara' },
  { keywords: ['bali', 'ubud', 'indonesia'], id: 'PKG-BALI-01', name: 'Bali Tropical Paradise' },
  { keywords: ['japan', 'cherry blossom', 'tokyo', 'kyoto'], id: 'PKG-JAPAN-01', name: 'Japan Cherry Blossom Discovery' },
  { keywords: ['dubai', 'uae', 'abu dhabi', 'burj'], id: 'PKG-DUBAI-01', name: 'Dubai Luxury Skyline & Desert' },
  { keywords: ['italy', 'amalfi', 'rome', 'capri', 'positano'], id: 'PKG-ITALY-01', name: 'Amalfi Coast & Rome Splendour' },
  { keywords: ['iceland', 'northern lights', 'reykjavik'], id: 'PKG-ICELAND-01', name: 'Iceland Northern Lights' },
  { keywords: ['europe', 'paris', 'london'], id: 'PKG-419ca801-c01c-49e6-bd3e-e5123129fcfa', name: 'European Grand Tour' },
]

/**
 * Returns the customer site base URL dynamically (localhost:5173 in dev, production URL in prod).
 */
export function getCustomerSiteBaseUrl() {
  if (typeof window !== 'undefined' && window.location) {
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      return 'http://localhost:5173'
    }
  }
  return (typeof import.meta !== 'undefined' && import.meta.env?.VITE_CUSTOMER_SITE_URL) || 'https://kraftyourtrip.com'
}

/**
 * Sanitizes phone numbers into strict E.164 digits for WhatsApp links.
 * Strips non-digits, strips leading zeros, and prefixes standard 10-digit Indian numbers with '91'.
 */
export function getCleanPhoneForWhatsApp(phone) {
  if (!phone) return ''
  let clean = String(phone).replace(/[^0-9]/g, '')
  if (!clean) return ''

  // Strip leading 0s (e.g. 09820012345 -> 9820012345)
  clean = clean.replace(/^0+/, '')

  // 10 digits national Indian number
  if (clean.length === 10) {
    clean = '91' + clean
  }

  return clean
}

/**
 * Resolves a 100% valid, clickable package URL on the customer site.
 * 1. Uses explicit valid packageUrl if available.
 * 2. Uses packageId / package_id if it matches a DB ID pattern (e.g. PKG-... or UUID).
 * 3. Matches destination against loaded packages array.
 * 4. Matches destination against canonical KNOWN_DESTINATION_MAP (e.g. 'Kashmir Valley...' -> 'PKG-KASHMIR-01').
 * 5. Fallback: links to customer catalog (/#destinations) so there are NEVER broken links.
 */
export function safeExternalHttpUrl(url, fallback = '') {
  if (!url || typeof url !== 'string') return fallback
  const trimmed = url.trim()
  if (!trimmed) return fallback
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href
    }
    return fallback
  } catch {
    return fallback
  }
}

export function getPackageUrl(enquiry, packages = []) {
  const baseUrl = safeExternalHttpUrl(getCustomerSiteBaseUrl(), 'https://kraftyourtrip.com')
  const fallbackUrl = `${baseUrl}/#destinations`
  if (!enquiry) return fallbackUrl

  // 1. Explicit valid packageUrl (restricted to http/https)
  if (enquiry.packageUrl && typeof enquiry.packageUrl === 'string' && enquiry.packageUrl.includes('/package/')) {
    const safeUrl = safeExternalHttpUrl(enquiry.packageUrl)
    if (safeUrl) return safeUrl
  }

  // 2. Exact packageId / package_id match
  const rawId = (enquiry.packageId || enquiry.package_id || '').trim()
  if (rawId && !['custom', 'custom-other', 'bespoke', 'other'].includes(rawId.toLowerCase())) {
    if (Array.isArray(packages) && packages.length > 0) {
      const foundInList = packages.find(p => p.id === rawId || p.id?.toLowerCase() === rawId.toLowerCase())
      if (foundInList) {
        return `${baseUrl}/package/${foundInList.id}`
      }
    }
    if (rawId.startsWith('PKG-') || /^[0-9a-f-]{36}$/i.test(rawId)) {
      return `${baseUrl}/package/${rawId}`
    }
  }

  // 3. Match destination / packageName against packages array
  const dest = (enquiry.packageName || enquiry.destination || '').trim().toLowerCase()
  if (dest) {
    if (Array.isArray(packages) && packages.length > 0) {
      const matchInPackages = packages.find(p => {
        const pName = (p.name || '').toLowerCase()
        const pId = (p.id || '').toLowerCase()
        return pName === dest || dest.includes(pName) || pName.includes(dest) || pId === dest
      })
      if (matchInPackages) {
        return `${baseUrl}/package/${matchInPackages.id}`
      }
    }

    // 4. Match against canonical KNOWN_DESTINATION_MAP
    for (const entry of KNOWN_DESTINATION_MAP) {
      if (entry.keywords.some(kw => dest.includes(kw))) {
        return `${baseUrl}/package/${entry.id}`
      }
    }
  }

  // 5. Safe, valid fallback to destinations catalog
  return `${baseUrl}/#destinations`
}

/**
 * Pre-populates a bespoke concierge greeting message for WhatsApp,
 * always including travel details and a valid package link.
 */
export function generateWhatsAppMessage(enquiry, packages = []) {
  if (!enquiry) return ''
  const name = enquiry.name || 'there'
  const dest = enquiry.destination || 'your upcoming trip'
  const guests = enquiry.guests ? `${enquiry.guests} traveler(s)` : 'your party'
  const dateStr = formatDateDisplay(enquiry.travelDate)
  const pkgUrl = getPackageUrl(enquiry, packages)

  return `Hello ${name}! This is the Kraft Your Trip concierge desk regarding your inquiry for ${dest} (${guests}, planned around ${dateStr}). We are curating your tailored luxury itinerary and would love to assist you with any custom preferences. View package details: ${pkgUrl}`
}

/**
 * Returns universal WhatsApp deep link using api.whatsapp.com.
 */
export function generateWhatsAppUrl(enquiry, packages = []) {
  if (!enquiry || !enquiry.phone) return ''
  const cleanPhone = getCleanPhoneForWhatsApp(enquiry.phone)
  if (!cleanPhone) return ''
  const text = generateWhatsAppMessage(enquiry, packages)
  return `https://api.whatsapp.com/send/?phone=${cleanPhone}&text=${encodeURIComponent(text)}`
}

/**
 * Generates email subject line for an inquiry.
 */
export function generateEmailSubject(enquiry) {
  if (!enquiry) return 'Kraft Your Trip Concierge — Inquiry'
  const dest = enquiry.destination || 'Bespoke Luxury Tour'
  return `Kraft Your Trip Concierge — Inquiry for ${dest}`
}

/**
 * Generates the plain text email body for clipboard copy and external web compose.
 */
export function generateEmailPlainText(enquiry, packages = []) {
  if (!enquiry) return ''
  const name = enquiry.name || 'Traveler'
  const dest = enquiry.destination || 'Luxury Tour'
  const guests = enquiry.guests ? `${enquiry.guests} traveler(s)` : 'your party'
  const dateStr = formatDateDisplay(enquiry.travelDate)
  const pkgUrl = getPackageUrl(enquiry, packages)

  return `Dear ${name},

Thank you for reaching out to Kraft Your Trip regarding your upcoming journey to ${dest} (${guests}).

Our concierge specialists are reviewing your request for travel around ${dateStr} and curating a bespoke itinerary.

Inquiry Overview:
- Destination: ${dest}
- Travel Window: ${dateStr}
- Party Size: ${guests}
- Package Itinerary: ${pkgUrl}
${enquiry.notes ? `- Special Requests: ${enquiry.notes}\n` : ''}
Could you please confirm if your dates are flexible, and if you have any preferred airline class or suite category?

Warm regards,
Kraft Your Trip Concierge Desk
+91 7046704693 | contact@kraftyourtrip.com
https://kraftyourtrip.com`
}

/**
 * Generates a direct 1-click web compose URL for Gmail.
 * Defaults to leaving body empty so pasted rich-text / HTML templates preserve full card styling.
 */
export function generateGmailWebComposeUrl(enquiry, packages = [], includeBody = false) {
  if (!enquiry || !enquiry.email) return ''
  const subject = generateEmailSubject(enquiry)
  let url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(enquiry.email)}&su=${encodeURIComponent(subject)}`
  if (includeBody) {
    const body = generateEmailPlainText(enquiry, packages)
    url += `&body=${encodeURIComponent(body)}`
  }
  return url
}

/**
 * Pre-populates an email mailto: URL with subject and structured travel overview including package link.
 */
export function generateEmailReplyUrl(enquiry, packages = []) {
  if (!enquiry || !enquiry.email) return ''
  const cleanEmail = String(enquiry.email).replace(/[\r\n?#]/g, '').trim()
  if (!cleanEmail) return ''
  const subject = generateEmailSubject(enquiry)
  const body = generateEmailPlainText(enquiry, packages)
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/**
 * Safely escapes HTML special characters to protect email previews against injection.
 */
export function escapeHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

/**
 * Generates an inline-styled, luxury HTML email template with package CTA as received by customer.
 */
export function generateConciergeEmailHtml(enquiry, packages = []) {
  if (!enquiry) return ''
  const name = escapeHtml(enquiry.name || 'Distinguished Traveler')
  const dest = escapeHtml(enquiry.destination || 'Bespoke Luxury Tour')
  const guests = escapeHtml(enquiry.guests ? `${enquiry.guests} traveler(s)` : 'Your Party')
  const dateStr = escapeHtml(formatDateDisplay(enquiry.travelDate))
  const safePkgUrl = safeExternalHttpUrl(getPackageUrl(enquiry, packages), 'https://kraftyourtrip.com/#destinations')
  const pkgUrl = escapeHtml(safePkgUrl)
  const notes = enquiry.notes ? escapeHtml(enquiry.notes.trim()) : null

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Kraft Your Trip Concierge</title>
</head>
<body style="margin: 0; padding: 24px 12px; background-color: #f7f6f2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #292524; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; border: 1px solid #e7e5e4; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.06);">
    <!-- Header Banner -->
    <tr>
      <td style="background-color: #1c1917; padding: 32px 28px; text-align: center; border-bottom: 2px solid #b45309;">
        <span style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.25em; color: #f59e0b; display: block; margin-bottom: 6px;">
          Bespoke Concierge Atelier
        </span>
        <h1 style="margin: 0; font-family: 'Playfair Display', Georgia, serif; font-size: 24px; font-weight: 700; letter-spacing: 0.02em; color: #ffffff;">
          KRAFT YOUR TRIP
        </h1>
        <p style="margin: 6px 0 0; font-size: 12px; color: #a8a29e; font-weight: 300;">
          Handcrafted Luxury Escapes Across 7 Continents
        </p>
      </td>
    </tr>

    <!-- Main Content -->
    <tr>
      <td style="padding: 32px 28px 24px;">
        <h2 style="margin: 0 0 14px; font-size: 19px; font-weight: 700; color: #1c1917; font-family: 'Playfair Display', Georgia, serif;">
          Dear ${name},
        </h2>
        <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.65; color: #57534e;">
          Thank you for entrusting Kraft Your Trip with your upcoming journey. Our concierge specialists have received your inquiry for <strong>${dest}</strong> and are actively curating a bespoke itinerary tailored to your party.
        </p>

        <!-- Itinerary Summary Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #fafaf9; border: 1px solid #e7e5e4; border-radius: 12px; margin: 20px 0; overflow: hidden;">
          <tr>
            <td style="padding: 14px 20px; border-bottom: 1px solid #e7e5e4; background-color: #f5f5f4;">
              <span style="font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.15em; color: #78716c;">
                Trip Inquiry Overview
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 20px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding: 5px 0; font-size: 13px; color: #78716c; width: 35%;">Destination</td>
                  <td style="padding: 5px 0; font-size: 13px; font-weight: 600; color: #1c1917;">${dest}</td>
                </tr>
                <tr>
                  <td style="padding: 5px 0; font-size: 13px; color: #78716c;">Travel Window</td>
                  <td style="padding: 5px 0; font-size: 13px; font-weight: 600; color: #1c1917;">${dateStr}</td>
                </tr>
                <tr>
                  <td style="padding: 5px 0; font-size: 13px; color: #78716c;">Party Size</td>
                  <td style="padding: 5px 0; font-size: 13px; font-weight: 600; color: #1c1917;">${guests}</td>
                </tr>
                ${notes ? `
                <tr>
                  <td style="padding: 5px 0; font-size: 13px; color: #78716c; vertical-align: top;">Special Requests</td>
                  <td style="padding: 5px 0; font-size: 13px; color: #44403c; line-height: 1.5;">${notes}</td>
                </tr>
                ` : ''}
              </table>
            </td>
          </tr>
        </table>

        <!-- Direct Package CTA Button -->
        <div style="text-align: center; margin: 24px 0 28px;">
          <a href="${pkgUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #b45309; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; padding: 13px 26px; border-radius: 9999px; box-shadow: 0 4px 12px rgba(180, 83, 9, 0.25);">
            View Curated Package Itinerary &rarr;
          </a>
          <span style="display: block; margin-top: 8px; font-size: 11px; color: #a8a29e;">
            Direct link: <a href="${pkgUrl}" style="color: #b45309; text-decoration: underline;">${pkgUrl}</a>
          </span>
        </div>

        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.65; color: #57534e;">
          A dedicated private concierge will connect with you to review flight arrangements, private suite upgrades, and custom culinary requests.
        </p>

        <!-- Signoff Block -->
        <div style="margin-top: 28px; padding-top: 20px; border-top: 1px solid #e7e5e4;">
          <p style="margin: 0; font-size: 13px; color: #78716c;">Warm regards,</p>
          <p style="margin: 3px 0 0; font-size: 14px; font-weight: 700; color: #1c1917;">Kraft Your Trip Concierge Desk</p>
          <p style="margin: 5px 0 0; font-size: 12px; color: #a8a29e;">
            +91 70467 04693 • contact@kraftyourtrip.com • https://kraftyourtrip.com
          </p>
        </div>
      </td>
    </tr>

    <!-- Footer -->
    <tr>
      <td style="background-color: #fafaf9; padding: 16px 28px; text-align: center; border-top: 1px solid #e7e5e4;">
        <p style="margin: 0; font-size: 11px; color: #a8a29e; line-height: 1.5;">
          © ${new Date().getFullYear()} Kraft Your Trip Private Limited. All rights reserved.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`
}
