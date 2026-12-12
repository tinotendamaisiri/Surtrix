// Who answered, wherever an expert's answer shows in the Workspace chat: their name and the
// verified badge. Only experts can answer a question or save an answer (firestore.rules),
// so every answer shown with this is from a verified expert.
export default function ExpertByline({ name }: { name: string }) {
  return (
    <p className="ws-expert-byline">
      <b>{name.trim() || 'A Surtrix Tech expert'}</b>
      <span className="ws-verified" aria-hidden="true">
        ✓
      </span>
      <span className="ws-verified-text">Verified expert</span>
    </p>
  )
}
