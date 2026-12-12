import { describe, expect, test } from 'vitest'
import {
  ACTIVE_WINDOW_MS,
  alertText,
  isActive,
  isKeyword,
  isStepId,
  MOST_TEXTS_A_DAY,
  nextCount,
  normalizePhone,
  parseReply,
  phoneOfAddress,
  questionLink,
  refFor,
  replyCandidates,
  whatsappAddress,
} from '../functions/src/alertRules.ts'
import { isFromTwilio, twilioSignatureFor, webhookResponse } from '../functions/src/twilioSignature.ts'
import { phoneProblem } from '../src/expertPhone.ts'

describe('phone alert rules (#129)', () => {
  test('a mobile number is kept in international form, or refused', () => {
    expect(normalizePhone(' +1 (555) 123-4567 ')).toBe('+15551234567')
    expect(normalizePhone('+263 77 123 4567')).toBe('+263771234567')
    for (const bad of ['5551234567', '+0123456789', '+1 555', '+1555123456789012', 'call me', '']) {
      expect(normalizePhone(bad), bad).toBeNull()
    }
  })

  test('a WhatsApp address is the number with whatsapp:, and a sender is read with or without it', () => {
    expect(whatsappAddress('+15551234567')).toBe('whatsapp:+15551234567')
    expect(phoneOfAddress('whatsapp:+15551234567')).toBe('+15551234567')
    expect(phoneOfAddress('WhatsApp:+15551234567')).toBe('+15551234567')
    expect(phoneOfAddress('+15551234567')).toBe('+15551234567')
    expect(phoneOfAddress('whatsapp:5551234567')).toBeNull()
    expect(phoneOfAddress('messenger:+15551234567')).toBeNull()
  })

  test('the page checks a number the same way the server does', () => {
    expect(phoneProblem('+1 555 123 4567')).toBeNull()
    expect(phoneProblem('')).toBeNull()
    expect(phoneProblem('555 123 4567')).toBe('Write your WhatsApp number with + and the country code, like +1 555 123 4567.')
  })

  test('an expert seen less than 2 minutes ago is active', () => {
    const now = 1_800_000_000_000
    expect(isActive(now - ACTIVE_WINDOW_MS + 1000, now)).toBe(true)
    expect(isActive(now - ACTIVE_WINDOW_MS, now)).toBe(false)
    expect(isActive(null, now)).toBe(false)
  })

  test('at most 20 texts an expert a UTC day, starting again the next day', () => {
    const now = Date.UTC(2026, 10, 29, 15)
    const day = Math.floor(now / 86_400_000)
    expect(nextCount(null, now)).toEqual({ day, count: 1 })
    expect(nextCount({ day, count: MOST_TEXTS_A_DAY - 1 }, now)).toEqual({ day, count: MOST_TEXTS_A_DAY })
    expect(nextCount({ day, count: MOST_TEXTS_A_DAY }, now)).toBeNull()
    expect(nextCount({ day: day - 1, count: MOST_TEXTS_A_DAY }, now)).toEqual({ day, count: 1 })
  })

  test('a question has a short reference, the same every time, from letters that are not mistaken', () => {
    expect(refFor('abc123')).toBe(refFor('abc123'))
    expect(refFor('abc123')).toMatch(/^[A-HJKMNP-Z2-9]{4}$/)
    const refs = new Set(Array.from({ length: 200 }, (_, i) => refFor(`question-${i}`)))
    expect(refs.size).toBeGreaterThan(190)
  })

  test('the text says the skill, the step, the question and how to answer, with no dashes', () => {
    const words = alertText(
      { skillTitle: 'Light an LED', stepNumber: 2, stepTitle: 'Add the resistor', question: 'Is the  resistor in the right row?' },
      'K7P2',
      questionLink('https://surtrix.tech/', 'q 1'),
    )
    expect(words).toBe(
      'Surtrix Tech: a learner needs help with "Light an LED", step 2: Add the resistor.\n' +
        'They asked: "Is the resistor in the right row?"\n' +
        'Reply to this message to answer (start with #K7P2 if several are open), or answer with a photo: https://surtrix.tech/#expert/q/q%201',
    )
    expect(words).not.toMatch(/[\u2013\u2014]/)
    const long = alertText({ skillTitle: 'S'.repeat(200), stepNumber: 40, stepTitle: 'T'.repeat(200), question: 'Q'.repeat(500) }, 'K7P2', 'https://surtrix.tech/#expert/q/AbCdEfGhIjKlMnOpQrSt')
    // At most three text message parts (153 characters each), however long the skill or question.
    expect(long.length).toBeLessThanOrEqual(3 * 153)
  })

  test('a reply may start with its reference; a word of four letters is not one', () => {
    expect(parseReply('#k7p2: Move the LED one row down.')).toEqual({ ref: 'K7P2', text: 'Move the LED one row down.' })
    expect(parseReply('Move the LED one row down.')).toEqual({ ref: null, text: 'Move the LED one row down.' })
    expect(parseReply('  #K7P2  ')).toEqual({ ref: 'K7P2', text: '' })
    expect(parseReply('#K7P2X wait')).toEqual({ ref: null, text: '#K7P2X wait' })
  })

  test("Twilio's opt out and help words are never an answer", () => {
    for (const word of ['STOP', 'stop', ' Stop. ', 'HELP', 'unsubscribe', 'START', 'join silver-otter', 'Join Silver-Otter', 'join  silver-otter']) expect(isKeyword(word), word).toBe(true)
    for (const words of ['Stop the power first.', 'Help them move the LED.', 'yes, row 10', 'Yes', 'YES.', 'join the red wire to row 10']) expect(isKeyword(words), words).toBe(false)
  })

  test('only a real step id is used', () => {
    for (const id of ['step-1', 'step-40']) expect(isStepId(id), id).toBe(true)
    for (const id of ['step-0', 'step-1/answers/x', 'steps', '../step-1', 'step-1a', '']) expect(isStepId(id), id).toBe(false)
  })

  test('a long text is cut by whole characters, never through an emoji', () => {
    const words = alertText({ skillTitle: 'Solder ' + '\u{1F525}'.repeat(60), stepNumber: 1, stepTitle: 'T', question: 'Q' }, 'K7P2', 'https://surtrix.tech/#expert/q/x')
    expect(words).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/)
  })

  test('a reply answers the question its reference names, else the newest of the last day', () => {
    const now = 1_800_000_000_000
    const alerts = [
      { questionId: 'old', ref: 'AAAA', sentAtMs: now - 2 * 86_400_000 },
      { questionId: 'a', ref: 'BBBB', sentAtMs: now - 3_600_000 },
      { questionId: 'b', ref: 'CCCC', sentAtMs: now - 60_000 },
    ]
    expect(replyCandidates(alerts, null, now)).toEqual(['b', 'a'])
    expect(replyCandidates(alerts, 'AAAA', now)).toEqual(['old'])
    expect(replyCandidates(alerts, 'ZZZZ', now)).toEqual([])
  })
})

describe("the reply webhook's Twilio signature (#129)", () => {
  const url = 'https://us-central1-surtrix-50d22.cloudfunctions.net/textReply'
  const params = { From: '+15551234567', Body: 'Move the LED.', MessageSid: 'SM00000000000000000000000000000000' }
  const signature = twilioSignatureFor('token-1', url, params)

  test('a request signed with the auth token over this address and these fields passes', () => {
    expect(isFromTwilio('token-1', signature, url, params)).toBe(true)
  })

  test('another token, address or body, or no signature, is refused', () => {
    expect(isFromTwilio('token-2', signature, url, params)).toBe(false)
    expect(isFromTwilio('token-1', signature, `${url}?x=1`, params)).toBe(false)
    expect(isFromTwilio('token-1', signature, url, { ...params, Body: 'Something else.' })).toBe(false)
    expect(isFromTwilio('token-1', undefined, url, params)).toBe(false)
    expect(isFromTwilio('', signature, url, params)).toBe(false)
  })
})

describe('the reply webhook (#129)', () => {
  const url = 'https://us-central1-surtrix-50d22.cloudfunctions.net/textReply'
  const params = { From: '+15551234567', Body: 'Move it & retry <now>.' }
  const signature = twilioSignatureFor('token-1', url, params)
  const check = { authToken: 'token-1', url }

  test('an unsigned, wrongly signed or GET request is refused before anything is read', async () => {
    let asked = 0
    const answer = async () => {
      asked += 1
      return 'x'
    }
    expect(await webhookResponse({ method: 'POST', signature: undefined, params }, check, answer)).toEqual({ status: 403, body: 'Forbidden' })
    expect((await webhookResponse({ method: 'POST', signature: 'bad', params }, check, answer)).status).toBe(403)
    expect((await webhookResponse({ method: 'GET', signature, params }, check, answer)).status).toBe(403)
    expect(asked).toBe(0)
  })

  test("a signed request texts back the answer's words, escaped, or nothing", async () => {
    const said = await webhookResponse({ method: 'POST', signature, params }, check, async (message) => `Saved: ${message.body}`)
    expect(said).toEqual({ status: 200, body: '<?xml version="1.0" encoding="UTF-8"?><Response><Message>Saved: Move it &amp; retry &lt;now&gt;.</Message></Response>' })
    const withPhoto = { ...params, NumMedia: '1' }
    let photos = -1
    await webhookResponse({ method: 'POST', signature: twilioSignatureFor('token-1', url, withPhoto), params: withPhoto }, check, async (message) => {
      photos = message.photos
      return null
    })
    expect(photos).toBe(1)
    const silent = await webhookResponse({ method: 'POST', signature, params }, check, async () => null)
    expect(silent.body).toBe('<?xml version="1.0" encoding="UTF-8"?><Response></Response>')
  })
})
