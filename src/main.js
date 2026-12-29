import React from "https://esm.sh/react@18.3.1";
import { createRoot } from "https://esm.sh/react-dom@18.3.1/client";
import { analyzeAudio } from "./services/audio-analyzer.js?v=__BUILD_VERSION__";

const h = React.createElement;
function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function App() {
  const [file, setFile] = React.useState(null);
  const [fileUrl, setFileUrl] = React.useState("");
  const [status, setStatus] = React.useState("idle");
  const [progress, setProgress] = React.useState(0);
  const [error, setError] = React.useState("");
  const [result, setResult] = React.useState(null);
  const [selectedChord, setSelectedChord] = React.useState(-1);
  const [dragging, setDragging] = React.useState(false);
  const [waveform, setWaveform] = React.useState([]);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [playbackRate, setPlaybackRate] = React.useState(1);
  const [loopEnabled, setLoopEnabled] = React.useState(false);
  const inputRef = React.useRef(null);
  const audioRef = React.useRef(null);

  React.useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);

  function loadFile(nextFile) {
    if (!nextFile) return;
    const audioExtensions = /\.(mp3|wav|m4a|aac|ogg|oga|flac|aiff|aif|opus|webm)$/i;
    if (!nextFile.type.startsWith("audio/") && !audioExtensions.test(nextFile.name)) {
      setError("오디오 파일만 업로드할 수 있어요.");
      return;
    }
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    setFile(nextFile);
    setFileUrl(URL.createObjectURL(nextFile));
    setResult(null); setWaveform([]); setCurrentTime(0);
    setError(""); setStatus("idle");
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      nextFile.arrayBuffer().then(data => ctx.decodeAudioData(data)).then(buffer => {
        const channel = buffer.getChannelData(0), count = 112, step = Math.max(1, Math.floor(channel.length / count));
        setWaveform(Array.from({length:count}, (_,i) => { let peak=0; for(let j=i*step;j<Math.min(channel.length,(i+1)*step);j+=8) peak=Math.max(peak,Math.abs(channel[j])); return Math.max(.08,peak); }));
        ctx.close();
      }).catch(() => ctx.close());
    }
  }

  async function runAnalysis() {
    if (!file) return;
    setStatus("analyzing");
    setError("");
    setResult(null);
    try {
      setProgress(0);
      const data = await analyzeAudio(file, setProgress);
      setResult(data);
      setStatus("done");
      setSelectedChord(0);
    } catch (e) {
      setError(e.message || "분석 중 문제가 발생했어요.");
      setStatus("idle");
    }
  }

  function jumpToChord(chord) {
    setSelectedChord(chord.index);
    if (audioRef.current) {
      audioRef.current.currentTime = chord.start;
      audioRef.current.play().catch(() => {});
    }
  }


  const activeChord = result?.chords?.[selectedChord];

  return h("div", { className: "app-shell" },
    h("header", { className: "topbar" },
      h("a", { className: "brand", href: "./", "aria-label": "Chordnote home" },
        h("span", { className: "brand-mark" }, "♪"),
        h("span", null, "chordnote")
      ),
      h("span", { className: "top-note" }, "FREE AUDIO CHORD ANALYZER")
    ),
    h("main", { className: "main-content" },
      h("section", { className: "hero" },
        h("div", { className: "eyebrow" }, h("span", { className: "eyebrow-dot" }), "YOUR MUSIC, DECODED"),
        h("h1", null, "Find the ", h("span", null, "chords.")),
        h("p", { className: "hero-copy" }, "음원을 넣고 코드 진행을 확인하세요."),
        h("p", { className: "hero-subcopy" }, "음원 업로드 · 코드 분석")
      ),
      h("section", { className: "workspace" },
        h("div", { className: "section-heading" },
          h("div", null, h("span", { className: "step-label" }, "01 / SOURCE"), h("h2", null, "음악 불러오기")),
          h("span", { className: "format-note" }, "MP3 · WAV · M4A · OGG")
        ),
        h("div", {
          className: "upload-zone" + (dragging ? " is-dragging" : "") + (file ? " has-file" : ""),
          onDragOver: e => { e.preventDefault(); setDragging(true); },
          onDragLeave: () => setDragging(false),
          onDrop: e => { e.preventDefault(); setDragging(false); loadFile(e.dataTransfer.files?.[0]); }
        },
          h("input", { ref: inputRef, type: "file", accept: "audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.flac,.aiff,.aif,.opus,.webm", hidden: true, onChange: e => loadFile(e.target.files?.[0]) }),
          h("div", { className: "upload-icon" }, file ? "♫" : "↑"),
          h("strong", null, file ? file.name : "오디오 파일을 여기에 놓으세요"),
          h("span", { className: "upload-caption" }, file ? "파일이 준비됐어요. 아래 버튼으로 분석할 수 있어요." : "또는"),
          h("button", { className: "button button-secondary", onClick: () => inputRef.current?.click() }, file ? "다른 파일 선택" : "파일 선택하기")
        ),
        file && h("div", { className: "file-strip" },
          h("span", { className: "file-type" }, "AUDIO"),
          h("span", { className: "file-name" }, file.name),
          h("button", { className: "text-button", onClick: () => { setFile(null); setFileUrl(""); setResult(null); setStatus("idle"); } }, "삭제")
        ),
        file && h("button", { className: "button button-primary analyze-button", disabled: status === "analyzing", onClick: runAnalysis },
          status === "analyzing" ? h(React.Fragment, null, h("span", { className: "spinner" }), `분석 중 ${progress}%`) : "코드 분석하기  →"
        ),
        error && h("p", { className: "error-message" }, error),
        status === "analyzing" && h("p", { className: "processing-note" }, "긴 음원도 분석 중 화면이 멈추지 않도록 나누어 처리하고 있어요.")
      ),
      result && h("section", { className: "results-section" },
        h("div", { className: "section-heading results-heading" },
          h("div", null, h("span", { className: "step-label" }, "02 / RESULT"), h("h2", null, "코드 분석 결과")),
          h("span", { className: "result-meta" }, `${formatTime(result.duration)} · ${result.chords.length}개 구간`)
        ),
        h("div", { className: "result-summary" },
          h("div", null, h("span", { className: "summary-label" }, "추정 조성"), h("strong", null, result.key)),
          h("div", null, h("span", { className: "summary-label" }, "코드 구간"), h("strong", null, result.chords.length + " CHORDS"))
        ),
        h("div", { className: "music-player" },
          h("div", { className: "player-topline" },
            h("div", { className: "track-info" }, h("span", { className: "summary-label" }, "NOW PLAYING"), h("strong", null, file?.name || "Audio track")),
            h("div", { className: "current-chord" }, activeChord?.name || "—")
          ),
          h("div", { className: "waveform", onClick: e => { if (!audioRef.current) return; const r=e.currentTarget.getBoundingClientRect(); const t=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*result.duration; audioRef.current.currentTime=t; setCurrentTime(t); } },
            waveform.length ? waveform.map((v,i)=>h("span",{key:i,className:"wave-bar"+(i/waveform.length<=currentTime/(result.duration||1)?" played":""),style:{height:Math.max(8,v*100)+"%"}})) : h("span",{className:"wave-loading"},"파형 준비 중")
          ),
          h("div", { className: "seek-row" },
            h("span", null, formatTime(currentTime)),
            h("input", { type:"range", min:0, max:result.duration||1, step:.1, value:Math.min(currentTime,result.duration||1), onChange:e=>{const t=Number(e.target.value);if(audioRef.current)audioRef.current.currentTime=t;setCurrentTime(t);}}),
            h("span", null, "-"+formatTime(Math.max(0,result.duration-currentTime)))
          ),
          h("div", { className: "transport-row" },
            h("button", { className:"transport-button", onClick:()=>{if(audioRef.current){if(audioRef.current.paused)audioRef.current.play().catch(()=>{});else audioRef.current.pause();}} }, "▶ / Ⅱ"),
            h("div", { className:"speed-controls" }, h("span",{className:"control-label"},"SPEED"), [0.75,1,1.25,1.5].map(rate=>h("button",{key:rate,className:"speed-button"+(playbackRate===rate?" active":""),onClick:()=>{setPlaybackRate(rate);if(audioRef.current)audioRef.current.playbackRate=rate;}},rate+"×"))),
            h("button", { className:"loop-button"+(loopEnabled?" active":""), onClick:()=>{setLoopEnabled(v=>!v);if(audioRef.current)audioRef.current.loop=!loopEnabled;} }, loopEnabled?"LOOP ON":"LOOP OFF")
          ),
          h("audio", { ref:audioRef, src:fileUrl, onTimeUpdate:e=>{const t=e.currentTarget.currentTime;setCurrentTime(t);const idx=result.chords.findIndex((c,i)=>t>=c.start&&(t<c.end||i===result.chords.length-1));if(idx>=0&&idx!==selectedChord)setSelectedChord(idx);}})
        ),
        h("div", { className:"chord-section-heading" }, h("div",null,h("span",{className:"step-label"},"CHORD TIMELINE"),h("h3",null,"코드 진행")),h("span",{className:"timeline-hint"},"코드를 누르면 해당 구간부터 재생")),
        h("div", { className: "chord-list" },
          result.chords.map(chord => h("button", { key:chord.index, className:"chord-chip"+(selectedChord===chord.index?" active":""), onClick:()=>jumpToChord(chord) },
            h("strong",null,chord.name),h("span",null,formatTime(chord.start))
          ))
        ),
        h("div", { className:"chord-detail" },
          h("div",{className:"detail-main"},h("span",{className:"summary-label"},"SELECTED CHORD"),h("strong",null,activeChord?.name||"—"),h("span",null,activeChord?formatTime(activeChord.start)+" — "+formatTime(activeChord.end):"코드를 선택하세요")),
          h("div",{className:"detail-notes"},h("span",{className:"summary-label"},"BAND PRACTICE"),h("p",null,activeChord?"선택한 코드 구간을 기준으로 연습하세요. 실제 기타·베이스·건반·드럼 개별 채보는 별도 음원 분리 및 악보 인식이 필요합니다.":"재생하거나 코드 카드를 선택하면 정보가 표시됩니다."))
        ),
        h("p", { className: "disclaimer" }, "자동 분석 결과는 참고용 추정치예요. 보컬·악기 구성, 녹음 상태에 따라 실제 코드와 다를 수 있어요.")
      )
    ),
    h("footer", { className: "footer" },
      h("span", null, "chordnote"),
      h("span", null, "Made for the love of music.")
    )
  );
}

createRoot(document.getElementById("root")).render(h(App));