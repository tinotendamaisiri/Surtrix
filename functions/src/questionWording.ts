// How an expert sees a learner's question (#141): without the request phrase the learner used to
// reach an expert, so "ask the expert if I can use pliers" shows as "Can I use pliers?". The
// question is stored as typed; this is only how it is shown. When the rest can not be made into
// a clean question, the message shows exactly as typed. Kept word for word the same in
// src/questionWording.ts (the dashboard) and functions/src/questionWording.ts (the email); a
// test checks the two files match.

// The request at the start: "ask the expert", "please ask an expert", "can you check with a real
// person", "send this to an expert:". Who is asked ends at a word's end, never "expert's".
const REQUEST =
  /^\s*(?:hey\s*,?\s*|please\s*,?\s*)?(?:can\s+you\s+|could\s+you\s+|would\s+you\s+)?(?:please\s+)?(?:ask|check\s+with|send\s+(?:this|that|it|my\s+question)\s+to|forward\s+(?:this|that|it)\s+to|pass\s+(?:this|that|it)\s+(?:on\s+)?to)\s+(?:an?\s+|the\s+|your\s+|my\s+)?(?:real\s+|human\s+|live\s+)?(?:experts?|human|person|technician)(?![\w'’])\s*(?:please\s*)?([,:]?)\s*/i

// "if I can use pliers" becomes "Can I use pliers": the helping word goes first. Only helping
// words that can lead a question as they are; "need to" becomes "do ... need to".
// A subject of up to four words, never one that holds its own clause ("the resistor that is in
// row 5"): those show as typed.
const SUBJECT = "(I|we|you|it|this|that|they|he|she|(?:the|my|this|that)(?:\\s+(?!(?:that|which|who|whose)\\b)[\\w-]+){1,3}?)"
const IF_HELPER = new RegExp(`^(?:if|whether)\\s+${SUBJECT}\\s+(can|could|should|may|might|must|will|would|am|is|are|was|were)\\s+(.+)$`, 'i')
const IF_NEED = new RegExp(`^(?:if|whether)\\s+${SUBJECT}\\s+(need|needs)\\s+to\\s+(.+)$`, 'i')

function subjectOf(who: string): string {
  return /^I$/i.test(who) ? 'I' : who
}

// The first letter capital, ending with the learner's own mark, or "?" when there was none.
function sentence(text: string, mark = '?'): string {
  const ending = /[.!?]+\s*$/.exec(text)?.[0].trim().slice(-1) ?? mark
  const words = text.trim().replace(/[.!?\s]+$/, '')
  return words === '' ? '' : `${words[0]!.toUpperCase()}${words.slice(1)}${ending}`
}

// Words that start a question, so a reworded one ends with "?"; anything else keeps its own end.
const QUESTION_START = /^(?:is|are|am|was|were|can|could|should|would|will|may|might|must|do|does|did|has|have|what|which|where|when|why|how|who)\b(?!\s+not\b)/i

export function shownQuestion(question: string): string {
  return reworded(question) || question
}

function reworded(question: string): string {
  const request = REQUEST.exec(question)
  if (!request) return ''
  const rest = question.slice(request[0].length).trim()
  // Only one sentence of at least two words is reworded: more ("... pliers. My LED is off.") or
  // a courtesy alone ("please", "thanks") shows as typed.
  if (rest.split(/\s+/).filter((word) => /\w/.test(word)).length < 2 || /[.!?]+\s+\S/.test(rest)) return ''
  if (/^(?:thank\s+you|thanks|many\s+thanks|please|cheers)(?:\s+(?:so\s+much|a\s+lot|very\s+much))?[\s.!]*$/i.test(rest)) return ''
  const helper = IF_HELPER.exec(rest)
  if (helper) return sentence(`${helper[2]!.toLowerCase()} ${subjectOf(helper[1]!)} ${helper[3]}`, '?').replace(/[.!]$/, '?')
  const need = IF_NEED.exec(rest)
  if (need) return sentence(`${/^needs$/i.test(need[2]!) ? 'does' : 'do'} ${subjectOf(need[1]!)} need to ${need[3]}`).replace(/[.!]$/, '?')
  // "ask an expert to check my wiring": the learner asks the expert to do something.
  const ask = /^to\s+(.+)$/i.exec(rest)
  if (ask) return sentence(`can you ${ask[1]}`).replace(/[.!]$/, '?')
  // After "ask the expert:" or "send this to an expert," the learner's own words follow.
  if (request[1]) return sentence(rest, QUESTION_START.test(rest) ? '?' : '')
  return ''
}
