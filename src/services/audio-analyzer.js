const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const CHORD_TYPES = [
  { suffix: "", intervals: [0, 4, 7] }, { suffix: "m", intervals: [0, 3, 7] },
  { suffix: "dim", intervals: [0, 3, 6] }, { suffix: "aug", intervals: [0, 4, 8] },
  { suffix: "sus2", intervals: [0, 2, 7] }, { suffix: "sus4", intervals: [0, 5, 7] },
  { suffix: "7", intervals: [0, 4, 7, 10] }, { suffix: "maj7", intervals: [0, 4, 7, 11] },
  { suffix: "m7", intervals: [0, 3, 7, 10] }
];

function fft(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [real[i], real[j]] = [real[j], real[i]]; [imag[i], imag[j]] = [imag[j], imag[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = -2 * Math.PI / len, wr0 = Math.cos(angle), wi0 = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wr = 1, wi = 0;
      for (let j = 0; j < len / 2; j++) {
        const uR = real[i + j], uI = imag[i + j];
        const vR = real[i + j + len / 2] * wr - imag[i + j + len / 2] * wi;
        const vI = real[i + j + len / 2] * wi + imag[i + j + len / 2] * wr;
        real[i + j] = uR + vR; imag[i + j] = uI + vI;
        real[i + j + len / 2] = uR - vR; imag[i + j + len / 2] = uI - vI;
        const nr = wr * wr0 - wi * wi0; wi = wr * wi0 + wi * wr0; wr = nr;
      }
    }
  }
}

function frameChroma(channels, start, sampleRate, frame, real, imag, chroma) {
  const n = frame.length;
  real.fill(0); imag.fill(0); chroma.fill(0);
  for (let i = 0; i < n; i++) {
    let sample = 0;
    for (let c = 0; c < channels.length; c++) sample += channels[c][start + i] || 0;
    sample /= channels.length;
    frame[i] = sample * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
    real[i] = frame[i];
  }
  fft(real, imag);
  for (let bin = 2; bin < n / 2; bin++) {
    const frequency = bin * sampleRate / n;
    if (frequency < 55 || frequency > 1800) continue;
    const note = ((Math.round(69 + 12 * Math.log2(frequency / 440)) % 12) + 12) % 12;
    const magnitude = Math.sqrt(Math.hypot(real[bin], imag[bin]));
    chroma[note] += magnitude;
  }
  let max = 0;
  for (let i = 0; i < 12; i++) if (chroma[i] > max) max = chroma[i];
  if (max) for (let i = 0; i < 12; i++) chroma[i] /= max;
}

function bestChord(chroma) {
  let best = { name: "N", score: -Infinity };
  for (let root = 0; root < 12; root++) for (const type of CHORD_TYPES) {
    let score = 0;
    for (let note = 0; note < 12; note++) {
      let included = false;
      for (const interval of type.intervals) if ((root + interval) % 12 === note) { included = true; break; }
      score += chroma[note] * (included ? 1 : -0.22);
    }
    score /= type.intervals.length;
    if (score > best.score) best = { name: NOTE_NAMES[root] + type.suffix, score };
  }
  let energy = 0; for (const v of chroma) energy += v;
  return energy < 0.15 || best.score < 0.08 ? { name: "N", score: 0 } : best;
}

function estimateKey(chroma) {
  const major = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
  const minor = [6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
  let best = { score: -Infinity, name: "알 수 없음" };
  for (let root = 0; root < 12; root++) for (const [profile, mode] of [[major, ""], [minor, "m"]]) {
    let score = 0;
    for (let i = 0; i < 12; i++) score += chroma[(i + root) % 12] * profile[i];
    if (score > best.score) best = { score, name: NOTE_NAMES[root] + mode };
  }
  return best.name;
}

export async function analyzeAudio(file, onProgress = () => {}) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("이 브라우저에서는 오디오 분석을 지원하지 않아요.");
  const context = new AudioContextClass();
  try {
    const audio = await context.decodeAudioData(await file.arrayBuffer());
    const channels = [];
    for (let c = 0; c < audio.numberOfChannels; c++) channels.push(audio.getChannelData(c));
    const frameSize = 8192;
    const segmentSeconds = 1.6;
    const segmentSamples = Math.round(audio.sampleRate * segmentSeconds);
    const frame = new Float32Array(frameSize), real = new Float64Array(frameSize), imag = new Float64Array(frameSize);
    const chromaA = new Float64Array(12), chromaB = new Float64Array(12);
    const totalChroma = new Float64Array(12);
    const chords = [];
    const segmentCount = Math.ceil(audio.length / segmentSamples);
    for (let segment = 0; segment < segmentCount; segment++) {
      const segmentStart = segment * segmentSamples;
      const first = segmentStart + Math.max(0, Math.floor((segmentSamples - frameSize) * 0.25));
      const second = segmentStart + Math.max(0, Math.floor((segmentSamples - frameSize) * 0.75));
      frameChroma(channels, first, audio.sampleRate, frame, real, imag, chromaA);
      frameChroma(channels, second, audio.sampleRate, frame, real, imag, chromaB);
      const avg = new Float64Array(12);
      for (let n = 0; n < 12; n++) { avg[n] = (chromaA[n] + chromaB[n]) / 2; totalChroma[n] += avg[n]; }
      const found = bestChord(avg);
      const start = segmentStart / audio.sampleRate;
      const end = Math.min(audio.duration, (segmentStart + segmentSamples) / audio.sampleRate);
      const previous = chords[chords.length - 1];
      if (previous && previous.name === found.name) previous.end = end;
      else chords.push({ index: chords.length, name: found.name, start, end, confidence: found.score });
      if (segment % 12 === 0) {
        onProgress(Math.round((segment / segmentCount) * 100));
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    if (!segmentCount) throw new Error("파일이 너무 짧거나 분석할 수 없는 오디오예요.");
    for (let n = 0; n < 12; n++) totalChroma[n] /= segmentCount;
    onProgress(100);
    return { duration: audio.duration, key: estimateKey(totalChroma), chords };
  } finally { await context.close(); }
}
