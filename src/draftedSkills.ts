// The example cards made into real skills (Tino, Nov 29). Each was drafted by the Create a
// skill pipeline (src/skillDraftCall.ts) from notes that gemini-3.5-flash-lite wrote from the
// card's title, trade, level and description, and saved as skills/{skillId}, created by
// Tino's expert account and published under his name. Not reviewed yet: the cards say
// "AI drafted · Reviewed by Tino soon", never verified. steps, minutes and badges are the
// saved skill's, so the card matches the Workspace. Written by the seed, not by hand, except
// that "Replace a light switch" was taken out on Nov 30 (#158): it is mains work, so its card is
// display only and its saved skill is unpublished.
import type { BadgeId } from './safety.ts'

export type DraftedSkill = { skillId: string; steps: number; minutes: number; badges: BadgeId[] }

// The name on Tino's experts entry, which the published skills carry.
export const DRAFTED_BY = 'Tino'

export const draftedSkills: Readonly<Record<string, DraftedSkill>> = {
  'Change the engine oil': { skillId: 'example-change-the-engine-oil', steps: 12, minutes: 45, badges: ['safety-glasses', 'gloves', 'heat-burns'] },
  'Replace a phone screen': { skillId: 'example-replace-a-phone-screen', steps: 12, minutes: 45, badges: ['safety-glasses', 'electricity', 'heat-burns', 'fumes', 'sharp-edges'] },
  'Replace front brake pads': { skillId: 'example-replace-front-brake-pads', steps: 12, minutes: 60, badges: ['safety-glasses', 'gloves', 'respirator', 'heat-burns'] },
  'Check AC refrigerant pressure': { skillId: 'example-check-ac-refrigerant-pressure', steps: 12, minutes: 20, badges: ['safety-glasses', 'gloves'] },
  'Replace a laptop battery': { skillId: 'example-replace-a-laptop-battery', steps: 12, minutes: 20, badges: ['safety-glasses', 'electricity'] },
  'Assemble a gearbox': { skillId: 'example-assemble-a-gearbox', steps: 10, minutes: 90, badges: ['safety-glasses', 'gloves', 'heat-burns'] },
  'Replace a faucet cartridge': { skillId: 'example-replace-a-faucet-cartridge', steps: 12, minutes: 30, badges: ['safety-glasses'] },
  'Solder header pins to a board': { skillId: 'example-solder-header-pins-to-a-board', steps: 12, minutes: 15, badges: ['safety-glasses', 'heat-burns', 'fumes'] },
  'Swap a 3D printer nozzle': { skillId: 'example-swap-a-3d-printer-nozzle', steps: 11, minutes: 20, badges: ['safety-glasses', 'electricity', 'heat-burns'] },
  'Knit a garter stitch scarf': { skillId: 'example-knit-a-garter-stitch-scarf', steps: 12, minutes: 180, badges: ['sharp-edges'] },
  'Adjust disc brakes': { skillId: 'example-adjust-disc-brakes', steps: 11, minutes: 15, badges: ['safety-glasses', 'gloves'] },
  'Replace a drone motor': { skillId: 'example-replace-a-drone-motor', steps: 12, minutes: 30, badges: ['safety-glasses', 'electricity', 'heat-burns'] },
  'Throw a bowl on the wheel': { skillId: 'example-throw-a-bowl-on-the-wheel', steps: 12, minutes: 30, badges: [] },
  'Replace a worn heel tip': { skillId: 'example-replace-a-worn-heel-tip', steps: 12, minutes: 30, badges: ['safety-glasses', 'sharp-edges'] },
  'Hem a dress on a sewing machine': { skillId: 'example-hem-a-dress-on-a-sewing-machine', steps: 12, minutes: 45, badges: ['heat-burns', 'sharp-edges'] },
  'Make fresh pasta by hand': { skillId: 'example-make-fresh-pasta-by-hand', steps: 9, minutes: 60, badges: ['sharp-edges'] },
  'Cook a French omelette': { skillId: 'example-cook-a-french-omelette', steps: 10, minutes: 10, badges: ['heat-burns'] },
  'Bake a sourdough loaf': { skillId: 'example-bake-a-sourdough-loaf', steps: 12, minutes: 600, badges: ['gloves', 'heat-burns', 'sharp-edges'] },
  'Temper chocolate': { skillId: 'example-temper-chocolate', steps: 10, minutes: 30, badges: ['heat-burns'] },
  'Patch a hole in drywall': { skillId: 'example-patch-a-hole-in-drywall', steps: 10, minutes: 180, badges: ['safety-glasses', 'respirator', 'electricity', 'sharp-edges'] },
  'Debone a whole chicken': { skillId: 'example-debone-a-whole-chicken', steps: 11, minutes: 20, badges: ['sharp-edges'] },
  'Re-caulk a bathtub': { skillId: 'example-re-caulk-a-bathtub', steps: 11, minutes: 180, badges: ['safety-glasses', 'gloves', 'fumes', 'sharp-edges'] },
  'Unclog a sink trap': { skillId: 'example-unclog-a-sink-trap', steps: 10, minutes: 20, badges: ['safety-glasses', 'gloves'] },
  'Flash an ESP32 board': { skillId: 'example-flash-an-esp32-board', steps: 10, minutes: 20, badges: ['electricity'] },
  'Build a desktop PC': { skillId: 'example-build-a-desktop-pc', steps: 10, minutes: 60, badges: ['electricity', 'sharp-edges'] },
  'Replace a phone charging port': { skillId: 'example-replace-a-phone-charging-port', steps: 12, minutes: 45, badges: ['safety-glasses', 'electricity', 'heat-burns'] },
  'Change a car tire': { skillId: 'example-change-a-car-tire', steps: 10, minutes: 30, badges: ['safety-glasses', 'gloves', 'sharp-edges'] },
  'Replace a bike chain': { skillId: 'example-replace-a-bike-chain', steps: 12, minutes: 20, badges: ['safety-glasses', 'gloves', 'sharp-edges'] },
  'Solder an SMD chip': { skillId: 'example-solder-an-smd-chip', steps: 12, minutes: 20, badges: ['safety-glasses', 'heat-burns', 'fumes'] },
  'Fold an origami crane': { skillId: 'example-fold-an-origami-crane', steps: 10, minutes: 15, badges: ['sharp-edges'] },
  'Cut a dovetail joint': { skillId: 'example-cut-a-dovetail-joint', steps: 12, minutes: 60, badges: ['safety-glasses', 'sharp-edges'] },
  'Change motorcycle oil': { skillId: 'example-change-motorcycle-oil', steps: 12, minutes: 25, badges: ['safety-glasses', 'gloves', 'heat-burns'] },
  'Wire wrap a pendant': { skillId: 'example-wire-wrap-a-pendant', steps: 10, minutes: 45, badges: ['safety-glasses', 'sharp-edges'] },
  'Use a micropipette': { skillId: 'example-use-a-micropipette', steps: 10, minutes: 5, badges: ['safety-glasses', 'gloves'] },
  'Make a leather wallet': { skillId: 'example-make-a-leather-wallet', steps: 10, minutes: 90, badges: ['safety-glasses', 'heat-burns', 'sharp-edges'] },
  'Prepare a microscope slide': { skillId: 'example-prepare-a-microscope-slide', steps: 8, minutes: 5, badges: ['safety-glasses', 'sharp-edges'] },
  'Run a gel electrophoresis': { skillId: 'example-run-a-gel-electrophoresis', steps: 8, minutes: 60, badges: ['safety-glasses', 'gloves', 'electricity', 'heat-burns', 'chemical-burns'] },
}
