// New question alerts on the expert dashboard (#134): a short sound, made in the browser so no
// audio file is needed, and a browser notification while the tab is in the background. Only
// while the dashboard is open: there is no service worker.
import { notificationText } from './expertDashboard.ts'
import type { OpenQuestion } from './experts.ts'

let audio: AudioContext | null = null

// Two short rising notes. Browsers may keep it silent until the expert has clicked once on the
// page; nothing else depends on it.
export function playChime(): void {
  try {
    audio ??= new AudioContext()
    void audio.resume()
    const start = audio.currentTime
    for (const [i, frequency] of [660, 880].entries()) {
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      tone.frequency.value = frequency
      tone.connect(volume).connect(audio.destination)
      const at = start + i * 0.16
      volume.gain.setValueAtTime(0.0001, at)
      volume.gain.exponentialRampToValueAtTime(0.25, at + 0.02)
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.3)
      tone.start(at)
      tone.stop(at + 0.32)
    }
  } catch (e) {
    console.warn('Could not play the new question sound', e)
  }
}

export type NotificationsState = 'unsupported' | 'default' | 'granted' | 'denied'

export function notificationsState(): NotificationsState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

// Asks once, from the pill's click.
export async function askForNotifications(): Promise<NotificationsState> {
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.requestPermission()
}

// Shows a notification for a new question when allowed and the tab is not in front. Clicking it
// brings the tab forward on that question.
export function notifyNewQuestion(question: OpenQuestion, open: (questionId: string) => void): void {
  if (notificationsState() !== 'granted' || (document.visibilityState === 'visible' && document.hasFocus())) return
  try {
    const { title, body } = notificationText(question)
    const shown = new Notification(title, { body, tag: question.id, icon: '/brand/icon-192.png' })
    shown.onclick = () => {
      window.focus()
      open(question.id)
      shown.close()
    }
  } catch (e) {
    console.warn('Could not show the new question notification', e)
  }
}
