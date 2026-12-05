export function playChime(context: AudioContext, output: AudioNode, severity: 'Attention' | 'Advisory') {
  const start = context.currentTime
  const frequencies = severity === 'Attention' ? [698, 880, 1047] : [440, 587]
  for (const [index, frequency] of frequencies.entries()) {
    const at = start + index * 0.19
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.type = severity === 'Attention' ? 'triangle' : 'sine'
    tone.frequency.value = frequency
    volume.gain.setValueAtTime(0, at)
    volume.gain.linearRampToValueAtTime(severity === 'Attention' ? 0.23 : 0.18, at + 0.02)
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.25)
    tone.connect(volume).connect(output)
    tone.onended = () => {
      tone.disconnect()
      volume.disconnect()
    }
    tone.start(at)
    tone.stop(at + 0.26)
  }
}
