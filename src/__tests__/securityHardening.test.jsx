import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import * as XLSX from 'xlsx'

const capturedSheets = []
vi.mock('xlsx', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    writeFile: vi.fn(),
    utils: {
      ...actual.utils,
      json_to_sheet: vi.fn((rows) => {
        capturedSheets.push(rows)
        return actual.utils.json_to_sheet(rows)
      }),
    },
  }
})

if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage?.clear) {
  const store = new Map()
  const mockStorage = {
    getItem: (key) => store.get(key) || null,
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
    get length() { return store.size },
    key: (i) => Array.from(store.keys())[i] || null,
  }
  globalThis.localStorage = mockStorage
  if (typeof window !== 'undefined') {
    window.localStorage = mockStorage
  }
}

import EmailPreviewModal from '../components/EmailPreviewModal'
import SpecialityCategoriesAdmin from '../components/SpecialityCategoriesAdmin'
import EnquiriesPage from '../components/EnquiriesPage'
import LoginPage from '../components/LoginPage'
import { clearSensitiveSessionStorage, SENSITIVE_CACHE_KEYS } from '../App'
import {
  generateConciergeEmailHtml,
  generateEmailReplyUrl,
  safeExternalHttpUrl,
} from '../utils/commsPipeline'
import {
  sanitizeSpreadsheetCell,
  sanitizeSpreadsheetRows,
} from '../utils/validation'

describe('Admin Dashboard Security Hardening', () => {
  beforeEach(() => {
    localStorage.clear()
    capturedSheets.length = 0
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sandboxes the EmailPreviewModal iframe to block script execution and same-origin access', () => {
    render(
      <EmailPreviewModal
        isOpen={true}
        onClose={() => {}}
        enquiry={{
          id: 'ENQ-101',
          name: 'Alice <script>alert(1)</script>',
          email: 'alice@example.com',
          destination: 'Swiss Alps',
          packageUrl: 'javascript:alert(1)',
        }}
        packages={[]}
      />
    )
    const iframe = screen.getByTitle('Email Template Rendered Preview')
    expect(iframe.getAttribute('sandbox')).toBe('')
    expect(iframe.getAttribute('srcdoc')).not.toContain('javascript:alert(1)')
    expect(iframe.getAttribute('srcdoc')).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('blocks javascript: and data: URLs in concierge email HTML and strips CRLF from mailto links', () => {
    expect(safeExternalHttpUrl('javascript:alert(1)', 'https://kraftyourtrip.com')).toBe('https://kraftyourtrip.com')
    expect(safeExternalHttpUrl('data:text/html,<script>1</script>', '')).toBe('')
    expect(safeExternalHttpUrl('https://kraftyourtrip.com/package/alps')).toBe('https://kraftyourtrip.com/package/alps')

    const html = generateConciergeEmailHtml({
      name: 'Bob',
      destination: 'Bali',
      travelDate: '2026-08-01<img src=x onerror=alert(1)>',
      packageUrl: 'javascript:alert(document.cookie)//package/',
      notes: 'VIP <b>only</b>',
    })
    expect(html).not.toContain('javascript:alert')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('VIP &lt;b&gt;only&lt;/b&gt;')

    const mailto = generateEmailReplyUrl({
      name: 'Bob',
      email: 'bob@example.com\r\n?cc=evil@attacker.test',
      destination: 'Bali',
    })
    expect(mailto.startsWith('mailto:bob%40example.com')).toBe(true)
    expect(mailto).not.toContain('cc=evil')
  })

  it('sanitizes formula-prefixed spreadsheet cells and applies sanitization to Enquiries Excel export', async () => {
    expect(sanitizeSpreadsheetCell('=CMD("calc")')).toBe("'=CMD(\"calc\")")
    expect(sanitizeSpreadsheetCell('+1234')).toBe("'+1234")
    expect(sanitizeSpreadsheetCell('-10+5')).toBe("'-10+5")
    expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)")
    expect(sanitizeSpreadsheetCell('\t=1+1')).toBe("'\t=1+1")
    expect(sanitizeSpreadsheetCell('  =1+1')).toBe("'  =1+1")
    expect(sanitizeSpreadsheetCell('+91 9123456789')).toBe('+91 9123456789')
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1")
    expect(sanitizeSpreadsheetCell('Safe Traveler')).toBe('Safe Traveler')
    expect(sanitizeSpreadsheetCell(42)).toBe(42)

    const cleaned = sanitizeSpreadsheetRows([{ Name: '=HYPERLINK("http://evil")', Guests: 2 }])
    expect(cleaned[0].Name).toBe("'=HYPERLINK(\"http://evil\")")
    expect(cleaned[0].Guests).toBe(2)

    vi.stubGlobal('fetch', vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          data: [
            {
              id: 'ENQ-SEC-1',
              name: '=1+1',
              email: 'lead@example.com',
              phone: '+919820012345',
              destination: '@malicious',
              travelDate: '2026-09-01',
              guests: 2,
              status: 'logged',
              notes: '=IMPORTXML("http://evil")',
            },
          ],
        }),
      })
    ))

    render(<EnquiriesPage API_URL="http://localhost:5000" token="tok" packages={[]} clients={[]} />)

    const exportBtn = await screen.findByTitle('Export filtered enquiries to Excel (.xlsx)')
    fireEvent.click(exportBtn)
    expect(capturedSheets.length).toBe(1)
    const exportedRows = capturedSheets[0]
    expect(exportedRows[0]['Customer Name']).toBe("'=1+1")
    expect(exportedRows[0].Phone).toBe("'+919820012345")
    expect(exportedRows[0].Destination).toBe("'@malicious")
    expect(exportedRows[0].Notes).toBe('\'=IMPORTXML("http://evil")')
    expect(XLSX.writeFile).toHaveBeenCalledTimes(1)
  })

  it('sends Authorization Bearer token on SpecialityCategoriesAdmin POST/PUT/DELETE mutations', async () => {
    const fetchMock = vi.fn((url, options = {}) => {
      if (!options.method || options.method === 'GET') {
        if (String(url).includes('/api/speciality-categories')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve([{ id: 'cat-1', name: 'Honeymoon', keyword: 'honeymoon', isActive: true }]),
          })
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) })
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<SpecialityCategoriesAdmin token="secret-jwt-token" addNotification={() => {}} />)
    await waitFor(() => expect(screen.getByText('Honeymoon')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: /Hide|Show|Active|Hidden/i }))
    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([, opts]) => opts?.method === 'PUT')
      expect(putCall).toBeTruthy()
      expect(putCall[1].headers.Authorization).toBe('Bearer secret-jwt-token')
    })

    fireEvent.click(screen.getByTitle('Delete Category'))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /^Delete Category$/i }))
    await waitFor(() => {
      const deleteCall = fetchMock.mock.calls.find(([, opts]) => opts?.method === 'DELETE')
      expect(deleteCall).toBeTruthy()
      expect(deleteCall[1].headers.Authorization).toBe('Bearer secret-jwt-token')
    })
  })

  it('clears all sensitive caches, tokens, and sync queue via clearSensitiveSessionStorage', () => {
    localStorage.setItem('kraft_token', 'tok')
    localStorage.setItem('kraft_refresh_token', 'ref')
    localStorage.setItem('kraft_user', JSON.stringify({ email: 'a@b.com' }))
    localStorage.setItem('kraft_sync_queue', JSON.stringify([{ id: 1 }]))
    for (const key of SENSITIVE_CACHE_KEYS) {
      localStorage.setItem(key, 'cached-pii')
    }

    clearSensitiveSessionStorage()

    expect(localStorage.getItem('kraft_token')).toBeNull()
    expect(localStorage.getItem('kraft_refresh_token')).toBeNull()
    expect(localStorage.getItem('kraft_user')).toBeNull()
    expect(localStorage.getItem('kraft_sync_queue')).toBeNull()
    for (const key of SENSITIVE_CACHE_KEYS) {
      expect(localStorage.getItem(key)).toBeNull()
    }
  })

  it('immediately strips sensitive URL query tokens on LoginPage mount while retaining state', async () => {
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState')
    window.history.pushState({}, '', '/?reset_token=raw-secret-token-123')

    render(<LoginPage onLogin={() => {}} />)

    await waitFor(() => {
      expect(replaceStateSpy).toHaveBeenCalled()
      expect(window.location.search).toBe('')
    })
    // Reset view remains active from captured state
    expect(screen.getByText(/Set a New Password/i)).toBeTruthy()
  })
})
