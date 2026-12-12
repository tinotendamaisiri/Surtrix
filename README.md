# Surtrix Tech

Surtrix Tech is an expert over your shoulder for hands-on work. You upload a procedure
(a manual, SOP or guide), point a camera at your bench, and Surtrix Tech guides you step
by step, catches mistakes, and calls a live human expert when the AI is unsure.
Expert answers are saved to the skill and reused, including offline.

Built for the Google #BuildHybridAI 2026 hackathon.

The app today has these screens:

* Home is the landing page: what Surtrix does, Try the demo, Create a skill, I am an
  expert (the expert dashboard) and How it works (also at `#how-it-works`). Its Skills
  section shows all 48 catalog skills in two slow carousel rows, the four home skills
  first, and a button to the Skills page.
* The Skills page (`#skills`, and `#skills/mine` for My skills): search, trade chips,
  and a pinned Quick to test row with Do something new, the demo skill (lighting an
  LED with a resistor on a breadboard) and four home skills you can try at a desk
  with no kit. Then the skills experts published under From experts, and All skills,
  a grid of 48 skills:
  * the four home skills, verified by Tino, first;
  * 36 skills drafted with AI for Tino's expert account, which open with Start and
    say "AI drafted" until he reviews them;
  * 8 examples that are display only: three first aid skills, the control panel
    relay, the chainsaw, MIG welding, the light switch and the brake pads.

  My skills lists the skills you saved, newest first. The landing and the Skills page
  read one skills catalog (`src/skillCatalog.ts`). Every skill that opens, the demo
  skill too, is stored in Firestore like any saved skill.
* The coach (`#coach/{skill id}`) walks you through a skill one step at a time, next
  to a live camera preview. You move with Back and Next. With the camera on, Mark
  step done first has `gemini-4-hydrogen` in the cloud check the wiring against the
  step: if it is right the coach moves on; if not, it says what is wrong and what to
  move; if it cannot tell, Ask an Expert opens with its words. After any of those, or
  a failed check, Mark done anyway moves on. A check that takes over 8 seconds lets
  you carry on while it runs; at 30 seconds it gives up, and a failed check points to
  Ask an Expert in the chat. With the camera off, Mark step done
  moves on unchecked. While the camera is on, Gemini Nano in Chrome on a computer
  watches the bench on device: it says which of the step's parts it sees and whether
  an LED is lit. An answer takes about 2 to 4 seconds and the next look starts 3
  seconds later, so it answers about every 5 to 7 seconds. The first answer takes
  longer while Chrome loads the model. It never calls the cloud and never moves
  the step. Elsewhere the coach says watching needs Chrome on a computer.
  The chat, at the bottom of the left column, answers typed questions about the
  step with `gemini-3.5-flash-lite` in the cloud first, and with Gemini Nano on device
  when the cloud cannot answer (offline, a failed call, or no answer in 15 seconds).
  Each reply says where it ran, quotes a saved expert answer when one fits, and
  offers Ask an expert when it is not sure. While the camera is on, the cloud call
  carries the current camera photo with the message; Nano answers text only. Ask an
  Expert, in the chat, sends the current camera frame and your question about the
  step to a human expert. Your questions, the AI asking an expert by itself, and
  every expert reply show in the chat as they happen.
* The expert dashboard (`#expert`): an expert signs in with Google and sees every
  open question with the learner's photo and step, oldest first, and replies. The
  reply reaches the learner live and is saved under the skill's step. Under Your
  skills, Create a skill opens Create a skill, and each skill the expert made can be
  published to All skills or unpublished. Only Google accounts the Surtrix Tech team lists
  in Firestore's `experts` collection are experts.
* Create a skill (`#new-skill`): write notes or paste a procedure and attach files,
  and `gemini-4-hydrogen` in the cloud drafts the steps, tools, parts and safety
  badges for you to review. Try a sample fills in the demo skill's procedure, to try
  it without a document of your own. Save stores the skill and its steps in
  Firestore and opens its coach. You can edit your own skills later from My skills.
* Do something new (`#do-something-new`): type or say a hands-on task.
  `gemini-3.5-flash-lite` checks it is safe to guide and writes notes, then
  `gemini-4-hydrogen` drafts the skill the same way as Create a skill and opens its
  coach. Plainly dangerous tasks, such as mains wiring, gas or car brakes, are
  refused with the reason.
* The capture test page (`#capture-test`): a live camera preview, a question box and
  a Capture button. Each capture sends the frame and your question to Gemini and
  shows the answer, whether it came from the device or the cloud, and how long it
  took. It is used for measurements, is not linked from home, and opens only under
  `npm run dev` (#158): on staging and live the address goes home.

## Run it locally

You need Node 24.12 or newer, Java 21 and Chrome on a desktop computer. On a Mac,
install Java 21 with `brew install --cask temurin@21`. Surtrix Tech's scripts pick Java 21
for their own commands, so other projects keep their Java.

```
npm install
npm run dev:local
```

`npm run dev:local` starts the Firestore and Auth emulators, writes the demo skill
into the Firestore emulator, and starts the dev server; Ctrl+C stops both. To run them separately, use `npm run emulators` in one
terminal and `npm run dev` in another. Open http://localhost:5173 in Chrome. The
Emulator UI is at http://localhost:4000.

Local development never touches the real database or user accounts: Firestore and
Auth always go to the emulators. Gemini and App Check still use the real project.

### Settings in `.env.local`

`.env.local` sits in the project folder and is never committed.

* `VITE_APPCHECK_DEBUG_TOKEN`: the App Check debug token registered for local
  development. Ask a project owner for it. Without it, Chrome prints a new token in
  the DevTools console, and Gemini requests from localhost are refused until a
  project owner registers it in the Firebase console (Security, App Check, Apps tab,
  the `surtrix-web` menu, Manage debug tokens).
* `SURTRIX_WORKTREE`: 1, 2 or 3. Each git worktree that runs at the same time sets
  its own number, so their servers never share a port. Leave it out in the main
  folder (it counts as 1).

| `SURTRIX_WORKTREE` | Dev server | Firestore | Auth | Emulator UI | Hub | Logging | Tests' Firestore |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 (default) | 5173 | 8080 | 9099 | 4000 | 4400 | 4500 | 8180 |
| 2 | 5174 | 8081 | 9100 | 4001 | 4401 | 4501 | 8181 |
| 3 | 5175 | 8082 | 9101 | 4002 | 4402 | 4502 | 8182 |

The dev server stops with an error if its port is busy, because the Firebase web key
only accepts requests from localhost 5173 to 5175.

To try a capture, open http://localhost:5173/#capture-test, click Start camera,
allow camera access, type a question and click Capture.

### The demo skill

`scripts/seedDemoSkill.ts` writes the demo skill (`src/demoSkill.ts`) as
`skills/sample-led` with steps `step-1` to `step-4`, and 3 saved expert answers from
the Surtrix Tech team for common beginner mistakes on steps 2 and 4. `npm run dev:local` runs it
against the emulator. With `npm run emulators` and `npm run dev` in separate
terminals, run it once the emulators are up, with `.env.local` so it finds this
worktree's emulator:

```
node --env-file-if-exists=.env.local scripts/seedDemoSkill.ts emulator
```

To write it to the real Firestore (shared by staging and the
live site), run it with an access token of a project owner:

```
GOOGLE_ACCESS_TOKEN="$(gcloud auth print-access-token --account <owner account>)" node scripts/seedDemoSkill.ts real
```

Running it again rewrites only those documents and keeps any other answers stored
under the steps. Questions and expert answers point at these ids, so they never change.

### The demo skill's coach lines

The coach reads the demo skill's fixed lines (each step's instruction, its "can't see"
warning and its confirmations, 16 in all) from Firestore under
`skills/sample-led/steps/*/speech`, so they play at once. They are not in the repo. Remake
them when the demo skill's wording, or the speech model, voice or style in
`src/coachSpeech.ts`, changes; until then those lines are streamed every time.

1. With `npm run dev` running (the App Check debug token from `.env.local` is needed), open
   http://localhost:5173/scripts/demo-lines.html and click Make the lines. It makes one
   line every few seconds, to stay under the speech model's limit of about 10 requests a
   minute, about 3 minutes in all, and saves `demo-lines.json`.
   Chrome puts it in Downloads; delete any older `demo-lines.json` there first, so the
   new one keeps that name.
2. Write them, to the emulator or the real Firestore (with an owner's access token):

```
node --env-file-if-exists=.env.local scripts/uploadDemoLines.ts emulator ~/Downloads/demo-lines.json
GOOGLE_ACCESS_TOKEN="$(gcloud auth print-access-token --account <owner account>)" node scripts/uploadDemoLines.ts real ~/Downloads/demo-lines.json
```

The upload refuses a file made for other words, model, voice or style, or that is not
exactly the demo's lines. Lines made earlier stay in Firestore and are never played. Delete
`demo-lines.json` afterwards; it never goes in the repo. `npm run dev:local` does not load
these lines into the emulator, so there they are streamed unless uploaded as above.

### Clearing test data

Staging and the live site share one database, so staging checks leave test skills,
questions, saved answers and anonymous learners behind. `scripts/cleanupTestData.ts`
lists them and, only with `--delete`, deletes them. It keeps the demo skill with its
seeded answers, every experts entry and every Google account, and never touches
anything created after its cutoff time:

```
GOOGLE_ACCESS_TOKEN="$(gcloud auth print-access-token --account <owner account>)" node scripts/cleanupTestData.ts real
```

The dry run uses now as the cutoff and prints the command that deletes exactly its list,
with that cutoff as `--before`. Check the list before running it.

### Checks

`npm run check` runs the lint, the typecheck, the production build and the tests.
`npm test` runs only the tests: the Firestore rules tests, against their own
Firestore emulator.

## How Firebase AI Logic is used

All AI calls go through the Firebase AI Logic Web SDK (`firebase/ai`) with the
Gemini Developer API, protected by Firebase App Check with reCAPTCHA Enterprise. No
other model API is called. The coach labels each AI answer with where it ran (on
device or in the cloud), read from the response's `inferenceSource`.

Each job uses the inference mode that suits it:

| Job | Inference mode | Model |
|---|---|---|
| Picking the saved expert answer that fits a learner's question | `InferenceMode.PREFER_ON_DEVICE`: Gemini Nano in Chrome when it is ready, also offline; otherwise the cloud. If Nano was ready but its call failed, the cloud is tried once. | Gemini Nano, or `gemini-3.5-flash-lite` |
| Watching the bench while the camera is on (which parts are in view, is the LED lit) | `InferenceMode.ONLY_ON_DEVICE`: never sent to the cloud | Gemini Nano |
| Checking a spoken message was said to the coach about the task, not other talk in the room, before it goes to the chat | `InferenceMode.ONLY_ON_DEVICE`: a message Nano does not pass, or cannot check, never leaves the page | Gemini Nano |
| Chat replies | The cloud first (`ONLY_IN_CLOUD`), then Nano (`ONLY_ON_DEVICE`) when the cloud cannot answer: offline, a failed call, or no answer in 15 seconds. The app makes this choice, not the SDK, so it never falls back to Nano after a billing or quota refusal. The cloud goes first because Nano gave unsafe substitute advice in tests on Nov 18. | `gemini-3.5-flash-lite`, or Gemini Nano |
| Get ready (checks the bench before step 1) | `ONLY_IN_CLOUD` | `gemini-3.5-flash-lite` |
| Step check (judges the work when a step is marked done) | `ONLY_IN_CLOUD` | `gemini-4-hydrogen`, low thinking |
| Create a skill drafts | `ONLY_IN_CLOUD` | `gemini-4-hydrogen` |
| Do something new: the safety check and notes, then the draft | `ONLY_IN_CLOUD` | `gemini-3.5-flash-lite`, then `gemini-4-hydrogen` |
| The coach's voice | Cloud, streamed. Lines that never change are made once and kept; with no audio after 4 seconds, the browser's own voice says the line. | `gemini-3.8-flash-lite-tts`, Achird voice |

In short, the device watches and the cloud judges. Gemini Nano does the frequent, private
looks at the bench on the learner's computer, free and offline too. The cloud model
makes the judgments that need the most accuracy.

Without Gemini Nano (Safari, Firefox, a phone, or Chrome without the model) the app
still works through the cloud: Get ready, step checks, typed chat and saved answers.
This was checked on surtrix.com on Nov 30 with Nano hidden from the page. Two things
need Nano: watching the bench, where the coach says it needs Chrome on a computer,
and spoken chat messages, where the coach asks you to type instead (Nano checks a
spoken message on the device before it goes to the cloud chat).

The capture test page (`#capture-test`, local development only) tries any of the
three modes on a camera frame and shows where the answer ran and how long it took.

## Telling experts about a new question

On the expert dashboard a new question shows at once. When the skill's expert has not been
on the dashboard for 2 minutes, a Cloud Function (`emailExpert`, in `functions/src`) emails
them at their Google sign in address: the bench photo, the skill, the step, the question and
an "Answer this question" link that opens the question on `#expert`. At most one email per
question, 3 a day per learner and 20 a day per expert.

The email goes through the Firebase Trigger Email extension (Gmail SMTP): the function writes
`mail/{questionId}` and the extension sends it. The Gmail app password is the extension's
Secret Manager secret, set in the Firebase console, never in the repo. Firestore holds the
switch (`settings/emailAlerts`, with `on` and `demoExpertId`, the expert who answers for the
demo skill), the dashboard mark (`expertPresence/{userId}`), and the emails queued and
counted (`mail`, `emailAlerts`, `emailCounts`, `learnerEmailCounts`, server only). The
expert's address is read from Firebase Auth by the server. Each mail document gets
`expireAt` a day ahead, and a Firestore TTL policy on `mail.expireAt` deletes it then.
Firebase Extensions shut down on March 31, 2027
(https://extensions.dev/extensions/firebase/firestore-send-email); the same SMTP account can
then send from the function itself.

Setting it up once, as the owner account:

1. A personal Gmail account for the alerts, with 2-Step Verification on, and an app password
   from https://myaccount.google.com/apppasswords.
2. Firebase console, Extensions, "Trigger Email from Firestore": database `(default)` in
   `nam5`, Username & Password, SMTP connection URI
   `smtps://ADDRESS@gmail.com@smtp.gmail.com:465`, the app password as the SMTP password,
   collection `mail`, default FROM `Surtrix <ADDRESS@gmail.com>`, Firestore TTL type Never
   (the function sets `expireAt` itself), location `us-central1`.
3. The TTL policy that deletes mail documents a day later:
   `gcloud firestore fields ttls update expireAt --collection-group=mail --enable-ttl
   --project surtrix-50d22`.
4. `npx firebase deploy --only functions --project surtrix-50d22`. The pushes to `staging`
   and `main` deploy Hosting and the rules only, never functions.
5. Turn on `settings/emailAlerts` in the Firebase console.

The WhatsApp option through Twilio (#129) is kept in `functions/src/phoneFunctions.ts`,
switched off and not deployed: `index.ts` does not export it. To bring it back, export
`textExpert` and `textReply` from `index.ts`, set the secrets `TWILIO_ACCOUNT_SID` and
`TWILIO_AUTH_TOKEN`, point the WhatsApp sandbox's "When a message comes in" at
`https://us-central1-surtrix-50d22.cloudfunctions.net/textReply`, and turn on
`settings/phoneAlerts`. Each expert then joins the sandbox and sends `Surtrix` to it to start
its 24 hour window.

## The Firebase web key

`src/firebase-config.ts` contains the Firebase web API key. It is public by design:
every visitor's browser receives it, and it is not a secret. It is protected by
key restrictions (it only works from the Surtrix Tech sites and localhost 5173 to 5175,
and only for the Firebase services the app uses: App Check, AI Logic, Firestore and
Authentication) and by App Check, which refuses requests that do not come from the
real app.

## License

Apache 2.0, see [LICENSE](LICENSE).
