// How an expert sees a learner's question (#141): without the request phrase the learner used to
// reach an expert, so "ask the expert if I can use pliers" shows as "Can I use pliers?". The
// question is stored as typed; this is only how it is shown. When the rest can not be made into
// a clean question, the message shows exactly as typed. Kept word for word the same in
// src/questionWording.ts (the dashboard) and functions/src/questionWording.ts (the email); a
// test checks the two files match.

// The request at the start: "ask the expert", "please ask an expert", "can you check with a real
// person", "send this to an expert:". Who is asked ends at a word's end, never "expert's".
const REQUEST =
  /^\s*(?:hey\s*,?\s*|please\s*,?\s*)?(?:can\s+you\s+|could\s+you\s+|would\s+you\s+)?(?:please\s+)?(?:ask|check\s+with|send\s+(?:this|it|my\s+question)\s+to|forward\s+(?:this|it)\s+to)\s+(?:an?\s+|the\s+|your\s+|my\s+)?(?:real\s+|human\s+|live\s+)?(?:experts?|human|person|technician)(?![\w'’])\s*(?:please\s*)?([,:]?)\s*/i

// "if I can use pliers" becomes "Can I use pliers": the helping word goes first. Only helping
// words that can lead a question as they are; "need to" becomes "do ... need to".
const SUBJECT = "(I|we|you|it|this|that|they|he|she|(?:the|my|this|that)(?:\\s+[\\w-]+){1,3}?)"
const IF_HELPER = new RegExp(`^(?:if|whether)\\s+${SUBJECT}\\s+(can|could|should|may|might|must|will|would|am|is|are|was|were)\\s+(.+)$`, 'i')
const IF_NEED = new RegExp(`^(?:if|whether)\\s+${SUBJECT}\\s+(?:need|needs)\\s+to\\s+(.+)$`, 'i')

function subjectOf(who: string): string {
  return /^I$/i.test(who) ? 'I' : who
}

// The first letter capital, ending with the learner's own mark, or "?" when there was none.
function sentence(text: string, mark = '?'): string {
  const ending = /[.!?]+\s*$/.exec(text)?.[0].trim().slice(-1) ?? mark
  const words = text.trim().replace(/[.!?\s]+$/, '')
  return words === '' ? '' : `${words[0]!.toUpperCase()}${words.slice(1)}${ending}`
}

export function shownQuestion(question: string): string {
  const request = REQUEST.exec(question)
  if (!request) return question
  const rest = question.slice(request[0].length).trim()
  if (rest === '') return question
  const helper = IF_HELPER.exec(rest)
  if (helper) return sentence(`${helper[2]!.toLowerCase()} ${subjectOf(helper[1]!)} ${helper[3]}`, '?').replace(/[.!]$/, '?')
  const need = IF_NEED.exec(rest)
  if (need) return sentence(`do ${subjectOf(need[1]!)} need to ${need[2]}`).replace(/[.!]$/, '?')
  // "ask an expert to check my wiring": the learner asks the expert to do something.
  const ask = /^to\s+(.+)$/i.exec(rest)
  if (ask) return sentence(`can you ${ask[1]}`).replace(/[.!]$/, '?')
  if (/^about\s+\S/i.test(rest)) return sentence(`what ${rest}`)
  // After "ask the expert:" or "send this to an expert," the learner's own words follow.
  if (request[1]) return sentence(rest)
  return question
}
