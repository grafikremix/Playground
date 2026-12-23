const SFX = (file) => `experiments/beat-machine/sfx/${file}`

export const CATEGORIES = [
  { id: 'drums', label: 'Drums' },
  { id: 'bass', label: 'Bass' },
  { id: 'keys', label: 'Keys' },
  { id: 'guitar', label: 'Guitar' },
  { id: 'synth', label: 'Synth' },
  { id: 'fx', label: 'FX' },
]

/**
 * @typedef {'drum'|'epiano'|'piano'|'soundfont'|'file'} InstEngine
 * @typedef {{
 *   id: string,
 *   cat: string,
 *   name: string,
 *   cue: string,
 *   engine: InstEngine,
 *   kit?: string,
 *   sample?: string,
 *   instrument?: string,
 *   voice?: string,
 *   src?: string,
 *   gain?: number,
 *   volume?: number,
 *   duration?: number,
 *   reverb?: number,
 * }} Inst
 */

/** @type {Inst[]} */
export const INSTRUMENTS = [
  // —— Drums (smplr DrumMachine · TR-808 / LM-2 / 808-mini) ——
  { id: 'kick-808', cat: 'drums', name: '808 Kick', cue: '●', engine: 'drum', kit: 'TR-808', sample: 'kick', gain: 0.95, volume: 110 },
  { id: 'kick-dusty', cat: 'drums', name: 'Dusty Boom Bap Kick', cue: '●', engine: 'drum', kit: 'LM-2', sample: 'kick', gain: 0.9, volume: 108 },
  { id: 'kick-house', cat: 'drums', name: 'House Kick', cue: '●', engine: 'drum', kit: '808-mini', sample: 'kick', gain: 0.92, volume: 112 },
  { id: 'snare-crisp', cat: 'drums', name: 'Crisp Snare', cue: '■', engine: 'drum', kit: 'TR-808', sample: 'snare', gain: 0.78, volume: 100 },
  { id: 'snare-lofi', cat: 'drums', name: 'Lo-Fi Snare', cue: '■', engine: 'drum', kit: 'LM-2', sample: 'snare-m', gain: 0.76, volume: 98 },
  { id: 'clap', cat: 'drums', name: 'Clap', cue: '‡', engine: 'drum', kit: 'TR-808', sample: 'clap', gain: 0.72, volume: 96 },
  { id: 'rim', cat: 'drums', name: 'Rimshot', cue: '·', engine: 'drum', kit: 'TR-808', sample: 'rimshot', gain: 0.62, volume: 90 },
  { id: 'hat-closed', cat: 'drums', name: 'Closed Hat', cue: 'x', engine: 'drum', kit: 'TR-808', sample: 'hihat-close', gain: 0.48, volume: 82 },
  { id: 'hat-open', cat: 'drums', name: 'Open Hat', cue: '✶', engine: 'drum', kit: 'TR-808', sample: 'hihat-open', gain: 0.52, volume: 84 },
  { id: 'shaker', cat: 'drums', name: 'Shaker', cue: '~', engine: 'drum', kit: 'LM-2', sample: 'cabasa', gain: 0.42, volume: 78 },
  { id: 'tom', cat: 'drums', name: 'Tom', cue: '○', engine: 'drum', kit: 'TR-808', sample: 'mid-tom', gain: 0.7, volume: 95 },
  { id: 'crash', cat: 'drums', name: 'Crash / Ride', cue: '✧', engine: 'drum', kit: 'LM-2', sample: 'crash', gain: 0.55, volume: 88 },

  // —— Bass (Soundfont · FluidR3_GM) ——
  { id: 'bass-sub', cat: 'bass', name: 'Sub 808', cue: '▬', engine: 'soundfont', instrument: 'synth_bass_1', voice: 'bassRoot', gain: 0.88, volume: 108, duration: 0.45, reverb: 0.08 },
  { id: 'bass-warm', cat: 'bass', name: 'Warm Lo-Fi Bass', cue: '▬', engine: 'soundfont', instrument: 'acoustic_bass', voice: 'bassWarm', gain: 0.78, volume: 100, duration: 0.55, reverb: 0.12 },
  { id: 'bass-acid', cat: 'bass', name: 'Acid Bass', cue: '▬', engine: 'soundfont', instrument: 'synth_bass_2', voice: 'bassAcid', gain: 0.72, volume: 96, duration: 0.28, reverb: 0.1 },
  { id: 'bass-funk', cat: 'bass', name: 'Funk Slap Bass', cue: '▬', engine: 'soundfont', instrument: 'slap_bass_1', voice: 'bassFunk', gain: 0.68, volume: 94, duration: 0.22, reverb: 0.08 },
  { id: 'bass-house', cat: 'bass', name: 'Deep House Bass', cue: '▬', engine: 'soundfont', instrument: 'electric_bass_finger', voice: 'bassHouse', gain: 0.76, volume: 100, duration: 0.4, reverb: 0.1 },

  // —— Keys (ElectricPiano / SplendidGrandPiano / Soundfont) ——
  { id: 'rhodes', cat: 'keys', name: 'Rhodes Electric Piano', cue: '♪', engine: 'epiano', instrument: 'CP80', voice: 'keysRhodes', gain: 0.62, volume: 92, duration: 0.7, reverb: 0.28 },
  { id: 'felt-piano', cat: 'keys', name: 'Felt Lo-Fi Piano', cue: '♪', engine: 'piano', voice: 'keysFelt', gain: 0.58, volume: 88, duration: 1.1, reverb: 0.32 },
  { id: 'piano-chord', cat: 'keys', name: 'Piano Chord', cue: '♫', engine: 'piano', voice: 'keysChord', gain: 0.55, volume: 86, duration: 1.0, reverb: 0.3 },
  { id: 'organ', cat: 'keys', name: 'Organ', cue: '♫', engine: 'soundfont', instrument: 'drawbar_organ', voice: 'keysOrgan', gain: 0.52, volume: 84, duration: 0.55, reverb: 0.22 },
  { id: 'clav', cat: 'keys', name: 'Clavinet', cue: '♯', engine: 'soundfont', instrument: 'clavinet', voice: 'keysClav', gain: 0.55, volume: 90, duration: 0.2, reverb: 0.12 },

  // —— Guitar ——
  { id: 'guitar-clean', cat: 'guitar', name: 'Warm Clean Guitar', cue: '∿', engine: 'soundfont', instrument: 'electric_guitar_clean', voice: 'guitarClean', gain: 0.55, volume: 88, duration: 0.55, reverb: 0.24 },
  { id: 'guitar-pluck', cat: 'guitar', name: 'Lo-Fi Pluck', cue: '∿', engine: 'soundfont', instrument: 'acoustic_guitar_nylon', voice: 'guitarPluck', gain: 0.52, volume: 86, duration: 0.45, reverb: 0.26 },
  { id: 'guitar-mute', cat: 'guitar', name: 'Funk Mute Guitar', cue: '∿', engine: 'soundfont', instrument: 'electric_guitar_muted', voice: 'guitarMute', gain: 0.5, volume: 84, duration: 0.12, reverb: 0.08 },
  { id: 'guitar-acoustic', cat: 'guitar', name: 'Acoustic Strum', cue: '∿', engine: 'soundfont', instrument: 'acoustic_guitar_steel', voice: 'guitarAcoustic', gain: 0.54, volume: 88, duration: 0.7, reverb: 0.28 },

  // —— Synth ——
  { id: 'lead-analog', cat: 'synth', name: 'Analog Lead', cue: '▲', engine: 'soundfont', instrument: 'lead_2_sawtooth', voice: 'synthLead', gain: 0.48, volume: 82, duration: 0.35, reverb: 0.22 },
  { id: 'pluck-synth', cat: 'synth', name: 'Pluck Synth', cue: '▴', engine: 'soundfont', instrument: 'lead_3_calliope', voice: 'synthPluck', gain: 0.46, volume: 80, duration: 0.25, reverb: 0.2 },
  { id: 'acid-arp', cat: 'synth', name: 'Acid Arp', cue: '▴', engine: 'soundfont', instrument: 'lead_1_square', voice: 'synthArp', gain: 0.44, volume: 78, duration: 0.16, reverb: 0.16 },
  { id: 'warm-pad', cat: 'synth', name: 'Warm Pad', cue: '◈', engine: 'soundfont', instrument: 'pad_2_warm', voice: 'synthPad', gain: 0.42, volume: 76, duration: 1.4, reverb: 0.4 },
  { id: 'fm-bell', cat: 'synth', name: 'FM Bell', cue: '◇', engine: 'soundfont', instrument: 'fx_3_crystal', voice: 'synthBell', gain: 0.42, volume: 78, duration: 0.7, reverb: 0.34 },
  { id: 'brass-stab', cat: 'synth', name: 'Brass Stab', cue: '◆', engine: 'soundfont', instrument: 'synth_brass_1', voice: 'synthBrass', gain: 0.5, volume: 86, duration: 0.35, reverb: 0.2 },

  // —— FX (soundcn / Kenney · vendored mp3 for iOS Safari) ——
  { id: 'fx-chime', cat: 'fx', name: 'Bell Chime', cue: '✦', engine: 'file', src: SFX('chime-bell.mp3'), gain: 0.55 },
  { id: 'fx-impact', cat: 'fx', name: 'Soft Impact', cue: '◎', engine: 'file', src: SFX('impact-soft.mp3'), gain: 0.5 },
  { id: 'fx-metal', cat: 'fx', name: 'Metal Hit', cue: '◎', engine: 'file', src: SFX('impact-metal.mp3'), gain: 0.48 },
  { id: 'fx-laser', cat: 'fx', name: 'Laser Zap', cue: '⚡', engine: 'file', src: SFX('laser-retro.mp3'), gain: 0.45 },
  { id: 'fx-blaster', cat: 'fx', name: 'Sci-Fi Blaster', cue: '⚡', engine: 'file', src: SFX('laser-large.mp3'), gain: 0.42 },
  { id: 'fx-field', cat: 'fx', name: 'Force Field', cue: '↗', engine: 'file', src: SFX('force-field.mp3'), gain: 0.4 },
  { id: 'fx-boom', cat: 'fx', name: 'Crunch Boom', cue: '★', engine: 'file', src: SFX('explosion.mp3'), gain: 0.48 },
  { id: 'fx-static', cat: 'fx', name: 'Computer Noise', cue: '∷', engine: 'file', src: SFX('computer-noise.mp3'), gain: 0.35 },
  { id: 'fx-click', cat: 'fx', name: 'UI Click', cue: '·', engine: 'file', src: SFX('ui-click.mp3'), gain: 0.4 },
  { id: 'fx-confirm', cat: 'fx', name: 'UI Confirm', cue: '·', engine: 'file', src: SFX('ui-confirm.mp3'), gain: 0.42 },
  { id: 'fx-glass', cat: 'fx', name: 'Glass Chime', cue: '✦', engine: 'file', src: SFX('glass-chime.mp3'), gain: 0.45 },
  { id: 'fx-glitch', cat: 'fx', name: 'Glitch', cue: '∷', engine: 'file', src: SFX('glitch.mp3'), gain: 0.4 },
  { id: 'fx-drop', cat: 'fx', name: 'Drop', cue: '˅', engine: 'file', src: SFX('drop.mp3'), gain: 0.42 },
  { id: 'fx-power', cat: 'fx', name: 'Power Up', cue: '★', engine: 'file', src: SFX('power-up.mp3'), gain: 0.45 },
  { id: 'fx-tele', cat: 'fx', name: 'Phase Jump', cue: '◎', engine: 'file', src: SFX('phase-jump.mp3'), gain: 0.42 },
  { id: 'fx-riser', cat: 'fx', name: 'Riser', cue: '↗', engine: 'file', src: SFX('riser.mp3'), gain: 0.4 },
  { id: 'fx-pep', cat: 'fx', name: 'Pep Hit', cue: '·', engine: 'file', src: SFX('pep.mp3'), gain: 0.42 },
  { id: 'fx-phaser', cat: 'fx', name: 'Phaser Sweep', cue: '↗', engine: 'file', src: SFX('phaser.mp3'), gain: 0.4 },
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
