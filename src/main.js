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
  const [scorePart, setScorePart] = React.useState("전체");
  const [dragging, setDragging] = React.useState(false);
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
    setResult(null);
    setError("");
    setStatus("idle");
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
  const scoreParts = ["전체", "기타", "베이스", "건반", "드럼"];
  function chordRootName(name) {
    const match = name?.match(/^([A-G])([#♯b♭]?)/);
    if (!match) return "—";
    return match[1] + (match[2] || "");
  }
  function partGuide(chord, part) {
    const root = chordRootName(chord.name);
    if (part === "기타") return "코드 스트로크 · " + chord.name;
    if (part === "베이스") return "루트음 중심 · " + root;
    if (part === "건반") return "3화음 보이싱 · " + chord.name;
    if (part === "드럼") return "기본 8비트 그루브 · 킥 / 스네어 / 하이햇";
    return "코드 진행 기준 · " + chord.name;
  }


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
          
        ),
        h("div", { className: "player-card" },
          h("div", { className: "now-playing" },
            h("span", { className: "summary-label" }, "NOW PLAYING"),
            h("strong", null, activeChord?.name || "—")
          ),
          h("audio", { ref: audioRef, controls: true, src: fileUrl, onTimeUpdate: e => {
            const t = e.currentTarget.currentTime;
            const idx = result.chords.findIndex((c, i) => t >= c.start && (t < c.end || i === result.chords.length - 1));
            if (idx >= 0 && idx !== selectedChord) setSelectedChord(idx);
          } })
        ),
        h("div", { className: "chord-list" },
          result.chords.map(chord => h("button", {
            key: chord.index,
            className: "chord-chip" + (selectedChord === chord.index ? " active" : ""),
            onClick: () => jumpToChord(chord)
          },
            h("strong", null, chord.name),
            h("span", null, formatTime(chord.start))
          ))
        ),
        h("section", { className: "band-score" },
          h("div", { className: "score-title-row" },
            h("div", null, h("span", { className: "step-label" }, "03 / BAND GUIDE"), h("h2", null, "파트별 연주 가이드")),
            h("span", { className: "score-badge" }, "코드 분석 기반")
          ),
          h("div", { className: "score-warning" }, "원곡의 개별 악기를 분리 채보한 악보가 아니라, 분석된 코드로 만든 합주 연습용 가이드입니다."),
          h("div", { className: "score-tabs" }, scoreParts.map(part => h("button", {
            key: part, className: "score-tab" + (scorePart === part ? " active" : ""),
            onClick: () => setScorePart(part)
          }, part))),
          h("div", { className: "guide-list" },
            result.chords.map(chord => h("button", {
              key: chord.index,
              className: "guide-card" + (selectedChord === chord.index ? " active" : ""),
              onClick: () => jumpToChord(chord)
            },
              h("div", { className: "guide-card-top" },
                h("strong", null, chord.name),
                h("span", null, formatTime(chord.start))
              ),
              h("p", null, scorePart === "전체"
                ? "기타 코드 · 베이스 루트음 · 건반 화음 · 드럼 기본 리듬"
                : partGuide(chord, scorePart))
            ))
          )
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