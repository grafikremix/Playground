import { waterDrop, splash, laser, zap, whoosh, sparkle, staticBurst, plink, bubble, rainDrop, powerup, teleport } from 'plinkfx/sounds'

// Open Lo-Fi beds used as short texture hits (Idea 10 assets). Resolved at play time.
const OL = (cat, file) => `experiments/sound-browser/open-lofi/${cat}/${file}`

export const CATEGORIES = [
  { id: 'drums', label: 'Drums' },
  { id: 'bass', label: 'Bass' },
  { id: 'keys', label: 'Piano & Keys' },
  { id: 'guitar', label: 'Guitar' },
  { id: 'synth', label: 'Synth & Leads' },
  { id: 'fx', label: 'FX & Textures' },
]

/** @typedef {{ id: string, cat: string, name: string, cue: string, engine: 'tone'|'zzfx'|'plink'|'file', patch?: string, zz?: number[], sound?: Function, src?: string, gain?: number }} Inst */

/** @type {Inst[]} */
export const INSTRUMENTS = [
  // —— Drums ——
  { id: 'kick-808', cat: 'drums', name: '808 Kick', cue: '●', engine: 'tone', patch: 'kick808', gain: 0.9 },
  { id: 'kick-dusty', cat: 'drums', name: 'Dusty Boom Bap Kick', cue: '●', engine: 'zzfx', zz: [1.2, 0.02, 60, 0.01, 0.08, 0.28, 4, 1.8, , , , , , , , 0.1, 0.15], gain: 0.85 },
  { id: 'kick-house', cat: 'drums', name: 'House Kick', cue: '●', engine: 'tone', patch: 'kickHouse', gain: 0.88 },
  { id: 'snare-crisp', cat: 'drums', name: 'Crisp Snare', cue: '■', engine: 'tone', patch: 'snareCrisp', gain: 0.7 },
  { id: 'snare-lofi', cat: 'drums', name: 'Lo-Fi Snare', cue: '■', engine: 'zzfx', zz: [0.7, 0.05, 220, 0.01, 0.04, 0.18, 3, 1.4, , 0.2, , , , 0.4, , 0.15, 0.12], gain: 0.7 },
  { id: 'clap', cat: 'drums', name: 'Clap', cue: '‡', engine: 'tone', patch: 'clap', gain: 0.65 },
  { id: 'rim', cat: 'drums', name: 'Rimshot', cue: '·', engine: 'tone', patch: 'rim', gain: 0.55 },
  { id: 'hat-closed', cat: 'drums', name: 'Closed Hat', cue: 'x', engine: 'tone', patch: 'hatClosed', gain: 0.45 },
  { id: 'hat-open', cat: 'drums', name: 'Open Hat', cue: '✶', engine: 'tone', patch: 'hatOpen', gain: 0.5 },
  { id: 'shaker', cat: 'drums', name: 'Shaker', cue: '~', engine: 'tone', patch: 'shaker', gain: 0.4 },
  { id: 'tom', cat: 'drums', name: 'Tom', cue: '○', engine: 'tone', patch: 'tom', gain: 0.7 },
  { id: 'crash', cat: 'drums', name: 'Crash / Ride', cue: '✧', engine: 'tone', patch: 'crash', gain: 0.55 },

  // —— Bass ——
  { id: 'bass-sub', cat: 'bass', name: 'Sub 808', cue: '▬', engine: 'tone', patch: 'bassSub', gain: 0.85 },
  { id: 'bass-warm', cat: 'bass', name: 'Warm Lo-Fi Bass', cue: '▬', engine: 'tone', patch: 'bassWarm', gain: 0.7 },
  { id: 'bass-acid', cat: 'bass', name: 'Acid Bass', cue: '▬', engine: 'tone', patch: 'bassAcid', gain: 0.65 },
  { id: 'bass-funk', cat: 'bass', name: 'Funk Slap Bass', cue: '▬', engine: 'tone', patch: 'bassFunk', gain: 0.6 },
  { id: 'bass-house', cat: 'bass', name: 'Deep House Bass', cue: '▬', engine: 'tone', patch: 'bassHouse', gain: 0.7 },

  // —— Keys ——
  { id: 'rhodes', cat: 'keys', name: 'Rhodes Electric Piano', cue: '♪', engine: 'tone', patch: 'rhodes', gain: 0.55 },
  { id: 'felt-piano', cat: 'keys', name: 'Felt Lo-Fi Piano', cue: '♪', engine: 'tone', patch: 'feltPiano', gain: 0.55 },
  { id: 'piano-chord', cat: 'keys', name: 'Piano Chord', cue: '♫', engine: 'tone', patch: 'pianoChord', gain: 0.5 },
  { id: 'organ', cat: 'keys', name: 'Organ', cue: '♫', engine: 'tone', patch: 'organ', gain: 0.5 },
  { id: 'clav', cat: 'keys', name: 'Clavinet', cue: '♯', engine: 'tone', patch: 'clav', gain: 0.5 },

  // —— Guitar ——
  { id: 'guitar-clean', cat: 'guitar', name: 'Warm Clean Guitar', cue: '∿', engine: 'tone', patch: 'guitarClean', gain: 0.5 },
  { id: 'guitar-pluck', cat: 'guitar', name: 'Lo-Fi Pluck', cue: '∿', engine: 'tone', patch: 'guitarPluck', gain: 0.48 },
  { id: 'guitar-mute', cat: 'guitar', name: 'Funk Mute Guitar', cue: '∿', engine: 'tone', patch: 'guitarMute', gain: 0.48 },
  { id: 'guitar-acoustic', cat: 'guitar', name: 'Acoustic Strum', cue: '∿', engine: 'tone', patch: 'guitarAcoustic', gain: 0.5 },

  // —— Synth ——
  { id: 'lead-analog', cat: 'synth', name: 'Analog Lead', cue: '▲', engine: 'tone', patch: 'leadAnalog', gain: 0.45 },
  { id: 'pluck-synth', cat: 'synth', name: 'Pluck Synth', cue: '▴', engine: 'tone', patch: 'pluckSynth', gain: 0.45 },
  { id: 'acid-arp', cat: 'synth', name: 'Acid Arp', cue: '▴', engine: 'tone', patch: 'acidArp', gain: 0.42 },
  { id: 'warm-pad', cat: 'synth', name: 'Warm Pad', cue: '◈', engine: 'tone', patch: 'warmPad', gain: 0.4 },
  { id: 'fm-bell', cat: 'synth', name: 'FM Bell', cue: '◇', engine: 'tone', patch: 'fmBell', gain: 0.4 },
  { id: 'brass-stab', cat: 'synth', name: 'Brass Stab', cue: '◆', engine: 'tone', patch: 'brassStab', gain: 0.48 },

  // —— FX ——
  { id: 'fx-water', cat: 'fx', name: 'Plinkfx Water Drop', cue: '≈', engine: 'plink', sound: waterDrop, gain: 0.55 },
  { id: 'fx-splash', cat: 'fx', name: 'Water Splash', cue: '≈', engine: 'plink', sound: splash, gain: 0.45 },
  { id: 'fx-vinyl', cat: 'fx', name: 'Vinyl Hit', cue: '◎', engine: 'file', src: OL('late-night', 'electric-puddles.mp3'), gain: 0.35 },
  { id: 'fx-laser', cat: 'fx', name: 'Laser Zap', cue: '⚡', engine: 'plink', sound: laser, gain: 0.4 },
  { id: 'fx-zap', cat: 'fx', name: 'Soft Zap', cue: '⚡', engine: 'plink', sound: zap, gain: 0.4 },
  { id: 'fx-sweep', cat: 'fx', name: 'Sweep / Riser', cue: '↗', engine: 'tone', patch: 'sweep', gain: 0.4 },
  { id: 'fx-whoosh', cat: 'fx', name: 'Whoosh', cue: '↗', engine: 'plink', sound: whoosh, gain: 0.4 },
  { id: 'fx-choir', cat: 'fx', name: 'Choir / Vocal Chop', cue: '◉', engine: 'file', src: OL('ambient-lofi', 'cathedral-hiss.mp3'), gain: 0.32 },
  { id: 'fx-sparkle', cat: 'fx', name: 'Sparkle', cue: '✦', engine: 'plink', sound: sparkle, gain: 0.4 },
  { id: 'fx-static', cat: 'fx', name: 'Static Burst', cue: '∷', engine: 'plink', sound: staticBurst, gain: 0.35 },
  { id: 'fx-plink', cat: 'fx', name: 'Plink', cue: '·', engine: 'plink', sound: plink, gain: 0.4 },
  { id: 'fx-bubble', cat: 'fx', name: 'Bubble', cue: '◦', engine: 'plink', sound: bubble, gain: 0.4 },
  { id: 'fx-rain', cat: 'fx', name: 'Rain Drop', cue: '˅', engine: 'plink', sound: rainDrop, gain: 0.35 },
  { id: 'fx-power', cat: 'fx', name: 'Power Hit', cue: '★', engine: 'plink', sound: powerup, gain: 0.4 },
  { id: 'fx-tele', cat: 'fx', name: 'Teleport', cue: '◎', engine: 'plink', sound: teleport, gain: 0.4 },
  { id: 'fx-lofi-bed', cat: 'fx', name: 'Lo-Fi Texture', cue: '◎', engine: 'file', src: OL('chillhop', 'dusk-between-stoops.mp3'), gain: 0.28 },
]

export function byId(id) {
  return INSTRUMENTS.find((i) => i.id === id) || INSTRUMENTS[0]
}

export function byCategory(cat) {
  return INSTRUMENTS.filter((i) => i.cat === cat)
}

export function defaultInstrumentId() {
  return 'kick-808'
}
