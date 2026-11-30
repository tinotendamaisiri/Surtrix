// Do something new (see doSomethingNew.ts): one flash-lite call decides whether the task is safe
// to guide and writes the notes; then the Create a skill pipeline drafts the skill from them, and
// it is saved to the learner's My skills. All through firebase/ai with App Check.
import { getGenerativeModel, InferenceMode, Schema, ThinkingLevel } from 'firebase/ai'
import { ai } from './firebase'
import { NEW_TASK_INSTRUCTION, NEW_TASK_MODEL, parseNewTaskPlan, type NewTaskPlan } from './doSomethingNew.ts'
import { safeAlternative } from './getReady.ts'
import { cleanSkill, skillProblem } from './skillDraft.ts'
import { draftSkill } from './skillDraftCall.ts'
import { saveSkill } from './skills.ts'

const planModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_IN_CLOUD,
  inCloudParams: {
    model: NEW_TASK_MODEL,
    systemInstruction: NEW_TASK_INSTRUCTION,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: Schema.object({
        properties: {
          dangerous: Schema.boolean(),
          reason: Schema.string(),
          title: Schema.string(),
          notes: Schema.string(),
        },
        propertyOrdering: ['dangerous', 'reason', 'title', 'notes'],
      }),
      maxOutputTokens: 6144,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  },
})

export async function planNewTask(task: string): Promise<NewTaskPlan> {
  const result = await planModel.generateContent(`What the learner wants to do: ${task.trim()}`)
  return parseNewTaskPlan(result.response.text())
}

// Drafts the skill from the plan's notes and saves it as the learner's own. Null when the notes
// held no procedure.
export async function draftAndSave(plan: NewTaskPlan, task: string): Promise<string | null> {
  const { draft } = await draftSkill({ name: plan.title || task.trim(), trade: '', level: 'Beginner', notes: plan.notes, attachments: [] })
  if (!draft) return null
  // No expert checks these drafts, so a power swap for a power part is never saved (Nov 30).
  const tools = (draft.tools ?? []).map((t) => {
    const alternative = safeAlternative(t.name, t.alternative ?? null)
    return { name: t.name, ...(alternative ? { alternative } : {}) }
  })
  const skill = cleanSkill({ ...draft, tools, title: (plan.title || draft.title).slice(0, 200), level: 'Beginner' })
  if (skillProblem(skill)) return null
  return saveSkill(skill)
}
