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
  const [scorePart, setScorePart] = React.useState("기타");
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
  const nearbyChords = result?.chords?.slice(Math.max(0, selectedChord - 2), Math.min(result.chords.length, selectedChord + 3)) || [];

  const scoreSvgRef = React.useRef(null);
  const scorePitchNames = ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"];
  function chordInfo(symbol) {
    const m = (symbol || "").match(/^([A-G])([#♯b♭]?)(.*)$/);
    if (!m) return {root:0, intervals:[0,4,7]};
    const key=(m[1]+m[2]).replace("#","♯").replace("b","♭");
    let root=scorePitchNames.indexOf(key);
    if(root<0) root=({"D♭":1,"E♭":3,"G♭":6,"A♭":8,"B♭":10})[key] ?? 0;
    const suffix=m[3]||"";
    const intervals=suffix.startsWith("dim")?[0,3,6]:suffix.startsWith("aug")?[0,4,8]:suffix.startsWith("sus2")?[0,2,7]:suffix.startsWith("sus4")?[0,5,7]:suffix.startsWith("m")&&!suffix.startsWith("maj")?(suffix.includes("7")?[0,3,7,10]:[0,3,7]):suffix.includes("maj7")?[0,4,7,11]:suffix.includes("7")?[0,4,7,10]:[0,4,7];
    return {root,intervals};
  }
  function scoreNoteY(midi, clef, top) {
    const letterNames=["C","D","E","F","G","A","B"];
    const pitch=midi%12, octave=Math.floor(midi/12)-1;
    const letter=scorePitchNames[pitch][0];
    const natural={C:0,D:2,E:4,F:5,G:7,A:9,B:11}[letter];
    const accidental=pitch!==natural;
    const baseLetter=clef==="bass"?"G":"E";
    const baseOctave=clef==="bass"?2:4;
    const steps=(octave-baseOctave)*7+letterNames.indexOf(letter)-letterNames.indexOf(baseLetter);
    return {y:top+56-steps*5.2,accidental};
  }
  function renderBandScore() {
    const chords=result?.chords||[];
    const perSystem=4, systems=Math.ceil(chords.length/perSystem);
    const systemHeight=310, totalHeight=Math.max(330,systems*systemHeight+24);
    const systemNodes=[];
    for(let system=0;system<systems;system++){
      const y0=16+system*systemHeight;
      const slice=chords.slice(system*perSystem,(system+1)*perSystem);
      const rows=[
        {name:"GUITAR",clef:"treble",top:y0+25},
        {name:"BASS",clef:"bass",top:y0+92},
        {name:"KEYS",clef:"treble",top:y0+159},
        {name:"DRUMS",clef:"percussion",top:y0+226}
      ];
      const nodes=[];
      rows.forEach((row,ri)=>{
        const top=row.top;
        nodes.push(h("text",{key:"label"+ri,x:8,y:top+20,className:"score-instrument"},row.name));
        if(ri===0) nodes.push(h("text",{key:"clef"+ri,x:65,y:top+52,className:"score-clef"},"𝄞"));
        else if(ri===1) nodes.push(h("text",{key:"clef"+ri,x:65,y:top+52,className:"score-clef"},"𝄢"));
        else if(ri===2) nodes.push(h("text",{key:"clef"+ri,x:65,y:top+52,className:"score-clef"},"𝄞"));
        else nodes.push(h("text",{key:"clef"+ri,x:65,y:top+52,className:"score-clef"},"𝄥"));
        for(let line=0;line<5;line++) nodes.push(h("line",{key:"line"+ri+"-"+line,x1:108,y1:top+16+line*10.5,x2:894,y2:top+16+line*10.5,className:"staff-line"}));
      });
      slice.forEach((chord,mi)=>{
        const x0=112+mi*196, x1=x0+194, center=x0+97;
        const {root,intervals}=chordInfo(chord.name);
        const rootMidi=36+root;
        const guitarMidi=60+root;
        const keyMidi=60+root;
        const barNodes=[];
        barNodes.push(h("line",{key:"bar"+mi,x1:x0,y1:y0+37,x2:x0,y2:y0+280,className:"bar-line"}));
        barNodes.push(h("text",{key:"chord"+mi,x:x0+8,y:y0+12,className:"score-chord-label"},chord.name));
        barNodes.push(h("text",{key:"time"+mi,x:x0+8,y:y0+27,className:"score-time"},formatTime(chord.start)));
        // Guitar: repeated eighth-note chord strokes, not piano-style block chords.
        [0,1,2,3,4,5,6,7].forEach((beat)=>{
          const x=x0+22+beat*20;
          intervals.slice(0,3).forEach((iv,n)=>{
            const p=scoreNoteY(guitarMidi+iv+(n===2?12:0),"treble",rows[0].top);
            barNodes.push(h("ellipse",{key:"g"+mi+"-"+beat+"-"+n,cx:x,cy:p.y,rx:4.1,ry:3.1,className:"score-note"}));
          });
          barNodes.push(h("line",{key:"gs"+mi+"-"+beat,x1:x+3,y1:rows[0].top+49,x2:x+3,y2:rows[0].top+14,className:"note-stem"}));
          if(beat%2===1) barNodes.push(h("path",{key:"gf"+mi+"-"+beat,d:`M ${x+3} ${rows[0].top+14} q 12 5 8 15`,className:"note-flag"}));
        });
        // Bass: root / fifth / octave movement.
        [0,2,4,6].forEach((beat,i)=>{
          const midi=rootMidi+[0,7,0,12][i];
          const p=scoreNoteY(midi,"bass",rows[1].top), x=x0+24+beat*20;
          barNodes.push(h("ellipse",{key:"b"+mi+"-"+i,cx:x,cy:p.y,rx:4.4,ry:3.2,className:"score-note"}));
          barNodes.push(h("line",{key:"bs"+mi+"-"+i,x1:x+4,y1:p.y,x2:x+4,y2:p.y-27,className:"note-stem"}));
        });
        // Keys: sustained chord voicings, spread across both hands.
        const keyNotes=intervals.slice(0,4);
        keyNotes.forEach((iv,i)=>{
          const midi=keyMidi+iv+(i>=2?12:0);
          const p=scoreNoteY(midi,"treble",rows[2].top), x=x0+52+i*9;
          barNodes.push(h("ellipse",{key:"k"+mi+"-"+i,cx:x,cy:p.y,rx:4.5,ry:3.2,className:"score-note"}));
          barNodes.push(h("line",{key:"ks"+mi+"-"+i,x1:x+4,y1:p.y,x2:x+4,y2:p.y-30,className:"note-stem"}));
        });
        // Drums: kick on 1/3, snare on 2/4, steady eighth-note hi-hat.
        [0,1,2,3,4,5,6,7].forEach(beat=>{
          const x=x0+22+beat*20;
          barNodes.push(h("text",{key:"hat"+mi+"-"+beat,x:x-4,y:rows[3].top+24,className:"drum-hit"},"×"));
        });
        [0,4].forEach((beat,i)=>barNodes.push(h("ellipse",{key:"kick"+mi+"-"+i,cx:x0+22+beat*20,cy:rows[3].top+57,rx:4.5,ry:3.5,className:"drum-note"})));
        [2,6].forEach((beat,i)=>barNodes.push(h("ellipse",{key:"snare"+mi+"-"+i,cx:x0+22+beat*20,cy:rows[3].top+43,rx:4.5,ry:3.5,className:"drum-note"})));
        barNodes.push(h("line",{key:"endbar"+mi,x1:x1,y1:y0+37,x2:x1,y2:y0+280,className:"bar-line"}));
        nodes.push(h("g",{key:"measure"+mi},barNodes));
      });
      systemNodes.push(h("g",{key:"system"+system},nodes));
    }
    return h("svg",{ref:scoreSvgRef,className:"score-svg-full",viewBox:`0 0 910 ${totalHeight}`,width:910,height:totalHeight,xmlns:"http://www.w3.org/2000/svg",role:"img","aria-label":"전체 밴드 편곡 악보"},
      h("rect",{x:0,y:0,width:910,height:totalHeight,fill:"#f4f0df"}),
      h("text",{x:12,y:14,className:"score-page-title"},"CHORDNOTE · FULL BAND ARRANGEMENT"),
      systemNodes
    );
  }
  async function saveScorePng() {
    const svg=scoreSvgRef.current;
    if(!svg) return;
    const clone=svg.cloneNode(true);
    clone.setAttribute("xmlns","http://www.w3.org/2000/svg");
    const embeddedStyle=document.createElementNS("http://www.w3.org/2000/svg","style");
    embeddedStyle.textContent=".score-page-title{font:bold 10px monospace;letter-spacing:1.2px;fill:#68685f}.score-instrument{font:bold 8px monospace;letter-spacing:.6px;fill:#6c6d66}.staff-line{stroke:#85867d;stroke-width:.8}.bar-line{stroke:#565950;stroke-width:1}.score-clef{font-family:serif;font-size:38px;fill:#282b30}.score-chord-label{font:bold 11px sans-serif;fill:#262b32}.score-time{font:8px monospace;fill:#74756e}.score-note,.drum-note{fill:#252a32;stroke:none}.note-stem{stroke:#252a32;stroke-width:1}.note-flag{fill:none;stroke:#252a32;stroke-width:1.2}.drum-hit{font:15px serif;fill:#252a32}";
    clone.insertBefore(embeddedStyle,clone.firstChild);
    const source=new XMLSerializer().serializeToString(clone);
    const blob=new Blob([source],{type:"image/svg+xml;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const img=new Image();
    img.onload=()=>{
      const scale=2, canvas=document.createElement("canvas");
      canvas.width=img.width*scale; canvas.height=img.height*scale;
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#f4f0df";ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(png=>{
        if(!png)return;
        const pngUrl=URL.createObjectURL(png),a=document.createElement("a");
        a.href=pngUrl;a.download="chordnote-full-band-score.png";a.click();
        setTimeout(()=>URL.revokeObjectURL(pngUrl),1000);
      },"image/png");
    };
    img.onerror=()=>URL.revokeObjectURL(url);
    img.src=url;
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
        h("div", { className:"chord-strip-heading" },
          h("span", {className:"summary-label"}, "UP NEXT"),
          h("span", {className:"timeline-hint"}, "현재 코드 주변만 표시")
        ),
        h("div", { className:"chord-strip" },
          nearbyChords.map(chord => h("button", { key:chord.index, className:"chord-chip"+(selectedChord===chord.index?" active":""), onClick:()=>jumpToChord(chord) },
            h("strong",null,chord.name), h("span",null,formatTime(chord.start))
          ))
        ),
        h("section",{className:"score-panel"},
          h("div",{className:"score-panel-heading"},
            h("div",null,h("span",{className:"step-label"},"FULL BAND SCORE"),h("h3",null,"전체 합주 악보")),
            h("button",{className:"score-export-button",onClick:saveScorePng},"PNG 이미지 저장 ↓")
          ),
          h("div",{className:"score-sheet score-sheet-full"},renderBandScore()),
          h("p",{className:"score-note"},"전체 코드 진행을 여러 단으로 배치한 밴드 편곡 초안 · 기타 스트로크 / 베이스 라인 / 건반 보이싱 / 드럼 그루브")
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