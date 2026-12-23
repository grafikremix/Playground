// Pre-canned grooves for each BPM. Steps are arrays of 0/1 across all bars × 4.
// Voiced in A-minor / C-major jazz–lo-fi harmony so stacked lanes glue together.

function steps(pattern, bars) {
  const need = bars * 4
  const out = []
  while (out.length < need) out.push(...pattern)
  return out.slice(0, need).map((v) => !!v)
}

function lane(instrument, pattern, bars) {
  return { id: `${instrument}-${Math.random().toString(36).slice(2, 7)}`, instrument, steps: steps(pattern, bars) }
}

/** Chill 70 — soft lo-fi pocket with warm bass, felt piano, nylon pluck + vinyl-ish FX */
export function chillLoop(bars = 4) {
  return {
    bpm: 70,
    bpmKey: 'chill',
    bars,
    loop: true,
    lanes: [
      lane('kick-dusty', [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0], bars),
      lane('snare-lofi', [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], bars),
      lane('hat-closed', [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0], bars),
      lane('bass-warm', [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0], bars),
      lane('felt-piano', [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], bars),
      lane('guitar-pluck', [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0], bars),
      lane('fx-chime', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], bars),
      lane('fx-static', [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bars),
    ],
  }
}

/** Boom Bap 95 — dusty hip-hop with slap bass, clav, rim + click accents */
export function boomBapLoop(bars = 4) {
  return {
    bpm: 95,
    bpmKey: 'boombap',
    bars,
    loop: true,
    lanes: [
      lane('kick-dusty', [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1], bars),
      lane('snare-lofi', [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0], bars),
      lane('hat-closed', [1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1], bars),
      lane('rim', [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], bars),
      lane('bass-funk', [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0], bars),
      lane('clav', [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0], bars),
      lane('guitar-mute', [0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], bars),
      lane('fx-click', [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0], bars),
      lane('fx-pep', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0], bars),
    ],
  }
}

/** House 120 — four on the floor with deep bass, rhodes stabs, brass + riser FX */
export function houseLoop(bars = 4) {
  return {
    bpm: 120,
    bpmKey: 'house',
    bars,
    loop: true,
    lanes: [
      lane('kick-house', [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], bars),
      lane('clap', [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], bars),
      lane('hat-open', [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], bars),
      lane('hat-closed', [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1], bars),
      lane('bass-house', [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0], bars),
      lane('rhodes', [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], bars),
      lane('brass-stab', [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], bars),
      lane('fx-riser', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0], bars),
      lane('fx-confirm', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], bars),
    ],
  }
}

export const BPM = {
  chill: { key: 'chill', label: 'Chill', bpm: 70, example: chillLoop },
  boombap: { key: 'boombap', label: 'Boom Bap', bpm: 95, example: boomBapLoop },
  house: { key: 'house', label: 'House', bpm: 120, example: houseLoop },
}

export function exampleFor(key, bars = 4) {
  const meta = BPM[key] || BPM.boombap
  return meta.example(bars)
}

export function emptyProject(bars = 4, bpmKey = 'boombap') {
  return {
    bpm: (BPM[bpmKey] || BPM.boombap).bpm,
    bpmKey,
    bars,
    loop: true,
    lanes: [
      {
        id: `lane-${Math.random().toString(36).slice(2, 7)}`,
        instrument: 'kick-808',
        steps: Array.from({ length: bars * 4 }, () => false),
      },
    ],
  }
}
