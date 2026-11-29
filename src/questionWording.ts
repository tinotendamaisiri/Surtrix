// How an expert sees a learner's question (#141): without the request phrase the learner used to
// reach an expert, so "ask the expert if I can use pliers" shows as "Can I use pliers?". The
// question is stored as typed; this is only how it is shown. Kept word for word the same in
// src/questionWording.ts (the dashboard) and functions/src/questionWording.ts (the email); a
// test checks the two files match.

// The request at the start: "ask the expert", "please ask an expert", "can you check with a real
// person", "send this to an expert:".
const REQUEST =
  /^\s*(?:hey\s*,?\s*|please\s*,?\s*)?(?:can\s+you\s+|could\s+you\s+|would\s+you\s+)?(?:please\s+)?(?:ask|check\s+with|send\s+(?:this|it|my\s+question)\s+to|forward\s+(?:this|it)\s+to)\s+(?:an?\s+|the\s+|your\s+|my\s+)?(?:real\s+|human\s+|live\s+)?(?:experts?|human|person|technician)\s*(?:please\s*)?[,:]?\s*/i

// "if I can use pliers" becomes "Can I use pliers": the helping word goes first.
const IF_CLAUSE = /^(?:if|whether)\s+(I|we|you|it|this|that|they|he|she|the\s+\w+)\s+(can|could|should|may|might|must|will|would|need\s+to|am|is|are|was|were|has|have|did|do|does)\s+(.+)$/i

function sentence(text: string): string {
  const trimmed = text.trim().replace(/[.!?\s]+$/, '')
  return trimmed === '' ? '' : `${trimmed[0]!.toUpperCase()}${trimmed.slice(1)}?`
}

export function shownQuestion(question: string): string {
  const request = REQUEST.exec(question)
  if (!request) return question
  let rest = question.slice(request[0].length).trim()
  if (rest === '') return question
  const clause = IF_CLAUSE.exec(rest)
  if (clause) {
    const [, who, helper, what] = clause
    const subject = /^I$/i.test(who!) ? 'I' : who!
    rest = `${helper!.toLowerCase()} ${subject} ${what}`
  } else {
    rest = rest.replace(/^(?:if|whether|about)\s+/i, (word) => (/^about/i.test(word) ? 'what about ' : ''))
  }
  return sentence(rest) || question
}
