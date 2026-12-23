/**
 * Cohesive A-minor / C-major jazz–lo-fi harmony shared by all melodic lanes.
 * Progressions cycle over 16 steps (4 bars × 4) so stacking instruments
 * always lands in the same key center.
 */

const PROG = [
  // Am7 · Am7 · Fmaj7 · Fmaj7 · Cmaj7 · Cmaj7 · Em7 · Em7  (×2 across 16)
  0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3,
]

const BASS_ROOTS = [
  ['A1', 'A1', 'E2', 'A1'],
  ['F1', 'F1', 'C2', 'F1'],
  ['C2', 'C2', 'G1', 'C2'],
  ['E1', 'E1', 'B1', 'E1'],
]

const BASS_WARM = [
  ['A1', 'C2', 'E2', 'A1'],
  ['F1', 'A1', 'C2', 'F1'],
  ['C2', 'E2', 'G2', 'C2'],
  ['E1', 'G1', 'B1', 'E1'],
]

const BASS_WALK = [
  ['A1', 'C2', 'D2', 'E2'],
  ['F1', 'G1', 'A1', 'C2'],
  ['C2', 'D2', 'E2', 'G2'],
  ['E1', 'G1', 'A1', 'B1'],
]

const CHORDS = [
  ['A2', 'C3', 'E3', 'G3'], // Am7
  ['F2', 'A2', 'C3', 'E3'], // Fmaj7
  ['C3', 'E3', 'G3', 'B3'], // Cmaj7
  ['E2', 'G2', 'B2', 'D3'], // Em7
]

const RHODES = [
  ['A3', 'C4', 'E4'],
  ['F3', 'A3', 'C4'],
  ['C4', 'E4', 'G4'],
  ['E3', 'G3', 'B3'],
]

const ORGAN = [
  ['A2', 'E3', 'A3'],
  ['F2', 'C3', 'F3'],
  ['C3', 'G3', 'C4'],
  ['E2', 'B2', 'E3'],
]

const GUITAR_CLEAN = [
  ['A3', 'E4'],
  ['F3', 'C4'],
  ['C4', 'G4'],
  ['E3', 'B3'],
]

const GUITAR_PLUCK = ['A3', 'C4', 'E4', 'G4', 'A4', 'G4', 'E4', 'C4']
const GUITAR_MUTE = ['A3', 'A3', 'E3', 'A3', 'F3', 'F3', 'C4', 'F3']
const GUITAR_STRUM = [
  ['A2', 'E3', 'A3', 'C4'],
  ['F2', 'C3', 'F3', 'A3'],
  ['C3', 'G3', 'C4', 'E4'],
  ['E2', 'B2', 'E3', 'G3'],
]

const MELODY = ['A4', 'C5', 'E5', 'G5', 'E5', 'C5', 'B4', 'A4']
const ARP = ['A4', 'C5', 'E5', 'G5', 'A5', 'G5', 'E5', 'C5']
const BELL = ['E5', 'A5', 'C6', 'G5']
const BRASS = [
  ['A3', 'C4', 'E4'],
  ['F3', 'A3', 'C4'],
  ['C4', 'E4', 'G4'],
  ['E3', 'G3', 'B3'],
]
const PAD = CHORDS
const CLAV = ['A3', 'E4', 'A3', 'G3', 'F3', 'C4', 'F3', 'E3']

function progIndex(step) {
  return PROG[((step % 16) + 16) % 16]
}

function pick(list, step) {
  return list[((step % list.length) + list.length) % list.length]
}

function chordAt(step) {
  return CHORDS[progIndex(step)]
}

/**
 * Resolve the note(s) for a melodic instrument at a sequencer step.
 * @returns {{ notes: string[], velocity: number, duration?: number }}
 */
export function resolveVoice(voice, step = 0) {
  const s = ((step % 16) + 16) % 16
  const p = progIndex(s)
  const beat = s % 4

  switch (voice) {
    case 'bassRoot':
      return { notes: [BASS_ROOTS[p][beat]], velocity: beat === 0 ? 110 : 95 }
    case 'bassWarm':
      return { notes: [BASS_WARM[p][beat]], velocity: beat === 0 ? 100 : 88 }
    case 'bassAcid':
      return { notes: [BASS_WALK[p][beat]], velocity: 92 }
    case 'bassFunk':
      return { notes: [pick(['A2', 'C3', 'E2', 'G2', 'A2', 'E2', 'C3', 'D3'], s)], velocity: 96 }
    case 'bassHouse':
      return { notes: [BASS_ROOTS[p][beat === 3 ? 2 : beat]], velocity: 100 }
    case 'keysRhodes':
      return { notes: RHODES[p], velocity: 78 }
    case 'keysFelt':
      return { notes: chordAt(s), velocity: 72 }
    case 'keysChord':
      return { notes: chordAt(s), velocity: 76 }
    case 'keysOrgan':
      return { notes: ORGAN[p], velocity: 74 }
    case 'keysClav':
      return { notes: [pick(CLAV, s)], velocity: 90 }
    case 'guitarClean':
      return { notes: GUITAR_CLEAN[p], velocity: 82 }
    case 'guitarPluck':
      return { notes: [pick(GUITAR_PLUCK, s)], velocity: 84 }
    case 'guitarMute':
      return { notes: [pick(GUITAR_MUTE, s)], velocity: 88 }
    case 'guitarAcoustic':
      return { notes: GUITAR_STRUM[p], velocity: 80 }
    case 'synthLead':
      return { notes: [pick(MELODY, s)], velocity: 78 }
    case 'synthPluck':
      return { notes: [pick(ARP, s)], velocity: 80 }
    case 'synthArp':
      return { notes: [pick(ARP, s)], velocity: 82 }
    case 'synthPad':
      return { notes: PAD[p], velocity: 64 }
    case 'synthBell':
      return { notes: [pick(BELL, s)], velocity: 70 }
    case 'synthBrass':
      return { notes: BRASS[p], velocity: 86 }
    default:
      return { notes: ['A3'], velocity: 80 }
  }
}

/** Notes to preload for a voice (used with smplr notesToLoad). */
export function notesForVoice(voice) {
  const set = new Set()
  for (let step = 0; step < 16; step++) {
    for (const n of resolveVoice(voice, step).notes) set.add(n)
  }
  // A little headroom around the range
  ;['A1', 'C2', 'E2', 'A2', 'C3', 'E3', 'A3', 'C4', 'E4', 'A4', 'C5', 'E5'].forEach((n) => set.add(n))
  return [...set]
}
