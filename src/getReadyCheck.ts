// Get ready (see getReady.ts): one camera frame and the skill's tools and parts go to
// gemini-3.5-flash-lite in the cloud through firebase/ai (App Check is applied by the SDK).
// One call per check; no other model is called.
import { getGenerativeModel, InferenceMode, Schema, ThinkingLevel } from 'firebase/ai'
import type { CoachSkill } from './coach.ts'
import { ai } from './firebase'
import {
  missingItems,
  parseReadyAnswer,
  READY_GIVE_UP_MS,
  READY_INSTRUCTION,
  READY_MODEL,
  readyPrompt,
  type Missing,
  type ReadyItem,
} from './getReady.ts'

export type ReadyResult = { missing: Missing[]; source: string; ms: number }

// Throws when the call fails, takes longer than READY_GIVE_UP_MS or the answer is unusable.
export async function checkBench(
  skill: Pick<CoachSkill, 'title' | 'steps'>,
  items: readonly ReadyItem[],
  jpegBase64: string,
): Promise<ReadyResult> {
  const model = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: READY_MODEL,
      systemInstruction: READY_INSTRUCTION,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: Schema.object({
          properties: {
            items: Schema.array({
              items: Schema.object({
                properties: {
                  name: Schema.enumString({ enum: items.map((i) => i.name) }),
                  seen: Schema.boolean(),
                  alternative: Schema.string(),
                },
                propertyOrdering: ['name', 'seen', 'alternative'],
              }),
            }),
          },
        }),
        maxOutputTokens: 4096,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    },
  })
  const started = performance.now()
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const giveUp = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new DOMException('The bench check took too long.', 'TimeoutError'))
    }, READY_GIVE_UP_MS)
  })
  try {
    const result = await Promise.race([
      model.generateContent(
        [readyPrompt(skill, items), { type: 'inlineData', inlineData: { mimeType: 'image/jpeg', data: jpegBase64 } }],
        { signal: controller.signal },
      ),
      giveUp,
    ])
    return {
      missing: missingItems(items, parseReadyAnswer(result.response.text(), items)),
      source: result.response.inferenceSource ?? 'unknown',
      ms: Math.round(performance.now() - started),
    }
  } finally {
    clearTimeout(timer)
  }
}
