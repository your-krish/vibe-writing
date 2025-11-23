// ===== STATE =====
const state = {
    chunks: [],           // words or sentences depending on mode
    currentIndex: 0,
    isPlaying: false,
    timeoutId: null,

    // timing
    wordDelay: 1900,
    sentencePause: 2500,

    // reading mode: 'word' | 'sentence'
    readingMode: 'word',

    // TTS
    ttsEnabled: true,
    voices: [],
    selectedVoiceURI: null,

    // PDF
    pdfDoc: null,
    pdfTotalPages: 0,
    pdfCurrentPage: 1,
    pdfObjectUrl: null,

    // layout
    isResizing: false
};

// ===== DOM =====
const elements = {
    fileInput: document.getElementById("fileInput"),
    textInput: document.getElementById("textInput"),
    loadTextBtn: document.getElementById("loadTextBtn"),

    playBtn: document.getElementById("playBtn"),
    pauseBtn: document.getElementById("pauseBtn"),
    restartBtn: document.getElementById("restartBtn"),

    wordDelay: document.getElementById("wordDelay"),
    wordDelayLabel: document.getElementById("wordDelayLabel"),
    wordDelayValue: document.getElementById("wordDelayValue"),
    sentencePause: document.getElementById("sentencePause"),
    sentencePauseLabel: document.getElementById("sentencePauseLabel"),
    sentencePauseValue: document.getElementById("sentencePauseValue"),

    readingModeToggle: document.getElementById("readingModeToggle"),
    readingModeLabel: document.getElementById("readingModeLabel"),

    ttsToggle: document.getElementById("ttsToggle"),
    voiceSelect: document.getElementById("voiceSelect"),

    themeToggle: document.getElementById("themeToggle"),

    writingContent: document.getElementById("writingContent"),
    progressText: document.getElementById("progressText"),
    progressFill: document.getElementById("progressFill"),

    pdfPreviewContainer: document.getElementById("pdfPreviewContainer"),
    pdfPreview: document.getElementById("pdfPreview"),
    closePdfPreviewBtn: document.getElementById("closePdfPreviewBtn"),

    pdfPageControls: document.getElementById("pdfPageControls"),
    pdfPageSlider: document.getElementById("pdfPageSlider"),
    pdfPageCurrent: document.getElementById("pdfPageCurrent"),
    pdfPageTotal: document.getElementById("pdfPageTotal"),

    splitResizer: document.getElementById("splitResizer"),
    pageContainer: document.getElementById("pageContainer"),
    writingPage: document.querySelector(".writing-page")
};

// ===== INIT =====
function init() {
    attachEventListeners();
    loadThemePreference();
    loadReadingModePreference();
    initTTS();

    elements.wordDelayValue.textContent = state.wordDelay;
    elements.sentencePauseValue.textContent = state.sentencePause;
}

function attachEventListeners() {
    // File upload
    elements.fileInput.addEventListener("change", handleFileUpload);
    elements.loadTextBtn.addEventListener("click", handleLoadText);

    // Playback
    elements.playBtn.addEventListener("click", play);
    elements.pauseBtn.addEventListener("click", pause);
    elements.restartBtn.addEventListener("click", restart);

    // Timing sliders
    elements.wordDelay.addEventListener("input", e => {
        state.wordDelay = parseInt(e.target.value, 10);
        elements.wordDelayValue.textContent = state.wordDelay;
    });

    elements.sentencePause.addEventListener("input", e => {
        state.sentencePause = parseInt(e.target.value, 10);
        elements.sentencePauseValue.textContent = state.sentencePause;
    });

    // Reading mode
    elements.readingModeToggle.addEventListener("change", e => {
        state.readingMode = e.target.checked ? "sentence" : "word";
        localStorage.setItem("readingMode", state.readingMode);
        updateReadingModeUI();

        // Re-chunk current text (if any)
        const txt = elements.textInput.value.trim();
        if (txt) loadText(txt);
    });

    // TTS
    elements.ttsToggle.addEventListener("change", e => {
        state.ttsEnabled = e.target.checked;
    });

    elements.voiceSelect.addEventListener("change", e => {
        state.selectedVoiceURI = e.target.value || null;
        localStorage.setItem("ttsVoiceURI", state.selectedVoiceURI || "");
    });

    // Theme
    elements.themeToggle.addEventListener("change", toggleTheme);

    // PDF
    elements.closePdfPreviewBtn.addEventListener("click", () => hidePdfPreview());
    elements.pdfPageSlider.addEventListener("input", handlePdfPageChange);

    // Resizer
    if (elements.splitResizer) {
        elements.splitResizer.addEventListener("mousedown", startResize);
        window.addEventListener("mousemove", handleResize);
        window.addEventListener("mouseup", stopResize);
    }
}

// ===== READING MODE =====
function loadReadingModePreference() {
    const saved = localStorage.getItem("readingMode");
    if (saved === "sentence" || saved === "word") {
        state.readingMode = saved;
    }
    elements.readingModeToggle.checked = state.readingMode === "sentence";
    updateReadingModeUI();
}

function updateReadingModeUI() {
    const isSentenceMode = state.readingMode === "sentence";
    elements.readingModeLabel.textContent = isSentenceMode
        ? "Sentence-by-Sentence"
        : "Word-by-Word";

    elements.wordDelay.disabled = isSentenceMode;
    elements.sentencePause.disabled = isSentenceMode;
    elements.wordDelayLabel.classList.toggle("slider-disabled-label", isSentenceMode);
    elements.sentencePauseLabel.classList.toggle("slider-disabled-label", isSentenceMode);
}

// ===== SENTENCE SPLITTER =====
// Ensures each chunk is from the start of a sentence up to the next '.', '!' or '?'
function splitIntoSentences(text) {
    const normalized = text.replace(/\s+/g, " ").trim();
    if (!normalized) return [];

    const regex = /[^.!?]+[.!?]/g;
    const sentences = [];
    let match;

    while ((match = regex.exec(normalized)) !== null) {
        sentences.push(match[0].trim());
    }

    // trailing text without final punctuation
    const rest = normalized.slice(regex.lastIndex).trim();
    if (rest) sentences.push(rest);

    return sentences;
}

// ===== FILE / PDF =====
async function handleFileUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (file.type === "application/pdf") {
        await handlePdfFile(file);
    } else {
        await handleTextFile(file);
    }
}

async function handlePdfFile(file) {
    showPdfPreview(file);

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    state.pdfDoc = pdf;
    state.pdfTotalPages = pdf.numPages;

    elements.pdfPageTotal.textContent = pdf.numPages;
    elements.pdfPageSlider.max = pdf.numPages;
    elements.pdfPageSlider.min = 1;
    elements.pdfPageSlider.value = 1;
    elements.pdfPageCurrent.textContent = 1;
    elements.pdfPageControls.classList.add("visible");

    const text = await extractPdfPageText(1);
    elements.textInput.value = text;
    loadText(text);
}

async function extractPdfPageText(pageNumber) {
    if (!state.pdfDoc) return "";
    const page = await state.pdfDoc.getPage(pageNumber);
    const textContent = await page.getTextContent();
    return textContent.items.map(i => i.str).join(" ").trim();
}

async function handleTextFile(file) {
    hidePdfPreview();
    elements.pdfPageControls.classList.remove("visible");
    state.pdfDoc = null;
    state.pdfTotalPages = 0;

    const text = await file.text();
    elements.textInput.value = text;
    loadText(text);
}

async function handlePdfPageChange(e) {
    const page = parseInt(e.target.value, 10);
    state.pdfCurrentPage = page;
    elements.pdfPageCurrent.textContent = page;

    if (state.pdfDoc) {
        const txt = await extractPdfPageText(page);
        elements.textInput.value = txt;
        loadText(txt);
    }
}

function showPdfPreview(file) {
    if (state.pdfObjectUrl) {
        URL.revokeObjectURL(state.pdfObjectUrl);
    }
    const url = URL.createObjectURL(file);
    state.pdfObjectUrl = url;
    elements.pdfPreview.src = url;
    elements.pdfPreviewContainer.classList.add("visible");
}

function hidePdfPreview() {
    if (state.pdfObjectUrl) {
        URL.revokeObjectURL(state.pdfObjectUrl);
        state.pdfObjectUrl = null;
    }
    elements.pdfPreview.src = "";
    elements.pdfPreviewContainer.classList.remove("visible");
}

// ===== TEXT PROCESSING =====
function handleLoadText() {
    const text = elements.textInput.value.trim();
    if (!text) {
        alert("Please paste or upload some text first.");
        return;
    }
    loadText(text);
}

function loadText(text) {
    resetPlayback();

    if (state.readingMode === "sentence") {
        state.chunks = splitIntoSentences(text);
    } else {
        const matches = text.match(/\S+/g);
        state.chunks = matches || [];
    }

    if (state.chunks.length === 0) {
        alert("No valid text found.");
        return;
    }

    elements.writingContent.innerHTML = "";
    elements.playBtn.disabled = false;
    elements.pauseBtn.disabled = true;
    elements.restartBtn.disabled = false;

    updateProgress();
}

// ===== PLAYBACK =====
function play() {
    if (state.chunks.length === 0) return;
    state.isPlaying = true;
    elements.playBtn.disabled = true;
    elements.pauseBtn.disabled = false;
    playNextChunk();
}

function pause() {
    state.isPlaying = false;
    elements.playBtn.disabled = false;
    elements.pauseBtn.disabled = true;

    if (state.timeoutId) {
        clearTimeout(state.timeoutId);
        state.timeoutId = null;
    }

    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    const current = document.querySelector(".current");
    if (current) current.classList.remove("current");
}

function restart() {
    resetPlayback();
    elements.writingContent.innerHTML = "";
    updateProgress();
}

function resetPlayback() {
    state.currentIndex = 0;
    state.isPlaying = false;

    if (state.timeoutId) {
        clearTimeout(state.timeoutId);
        state.timeoutId = null;
    }

    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    elements.playBtn.disabled = state.chunks.length === 0;
    elements.pauseBtn.disabled = true;
}

function playNextChunk() {
    if (!state.isPlaying || state.currentIndex >= state.chunks.length) {
        if (state.currentIndex >= state.chunks.length) {
            resetPlayback();
            elements.restartBtn.focus();
        }
        return;
    }

    const chunk = state.chunks[state.currentIndex];

    const previous = document.querySelector(".current");
    if (previous) previous.classList.remove("current");

    const span = document.createElement("span");
    span.textContent = chunk + " ";
    span.className = state.readingMode === "sentence" ? "sentence current" : "word current";
    elements.writingContent.appendChild(span);
    span.scrollIntoView({ behavior: "smooth", block: "center" });

    if (state.ttsEnabled) {
        speakChunk(chunk);
    }

    state.currentIndex++;
    updateProgress();

    let delay = 0;
    if (state.readingMode === "word") {
        const endsSentence = /[.!?]$/.test(chunk);
        delay = endsSentence
            ? state.wordDelay + state.sentencePause
            : state.wordDelay;
    } else {
        // sentence mode: timing is handled by actual audio duration,
        // so we don't add extra delay
        delay = 0;
    }

    state.timeoutId = setTimeout(playNextChunk, delay);
}

// ===== TTS =====
function initTTS() {
    if (!("speechSynthesis" in window)) {
        elements.ttsToggle.disabled = true;
        elements.ttsToggle.checked = false;
        state.ttsEnabled = false;
        elements.voiceSelect.innerHTML = "<option>Not supported</option>";
        return;
    }

    state.selectedVoiceURI = localStorage.getItem("ttsVoiceURI") || null;

    function populateVoices() {
        const voices = window.speechSynthesis.getVoices();
        if (!voices || voices.length === 0) return;

        state.voices = voices;
        elements.voiceSelect.innerHTML = "";

        voices.forEach(v => {
            const opt = document.createElement("option");
            opt.value = v.voiceURI;
            opt.textContent = `${v.name} (${v.lang})`;
            elements.voiceSelect.appendChild(opt);
        });

        if (state.selectedVoiceURI) {
            const match = voices.find(v => v.voiceURI === state.selectedVoiceURI);
            if (match) {
                elements.voiceSelect.value = match.voiceURI;
            } else {
                elements.voiceSelect.selectedIndex = 0;
                state.selectedVoiceURI = voices[0].voiceURI;
            }
        } else {
            const preferred = voices.find(v =>
                /hi-IN|en-IN|en-GB|en-US/.test(v.lang)
            );
            const selected = preferred || voices[0];
            elements.voiceSelect.value = selected.voiceURI;
            state.selectedVoiceURI = selected.voiceURI;
        }
    }

    populateVoices();
    window.speechSynthesis.onvoiceschanged = populateVoices;

    // default TTS ON
    elements.ttsToggle.checked = true;
    state.ttsEnabled = true;
}

function speakChunk(text) {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    if (state.selectedVoiceURI && state.voices.length > 0) {
        const voice = state.voices.find(v => v.voiceURI === state.selectedVoiceURI);
        if (voice) {
            utterance.voice = voice;
            utterance.lang = voice.lang;
        }
    }

    synth.speak(utterance);
}

// ===== PROGRESS =====
function updateProgress() {
    const total = state.chunks.length;
    const current = state.currentIndex;
    const label = state.readingMode === "sentence" ? "sentences" : "words";
    elements.progressText.textContent = `${current} / ${total} ${label}`;

    const pct = total > 0 ? (current / total) * 100 : 0;
    elements.progressFill.style.width = `${pct}%`;
}

// ===== THEME =====
function toggleTheme(e) {
    const isDark = e.target.checked;
    document.body.classList.toggle("dark-mode", isDark);
    localStorage.setItem("theme", isDark ? "dark" : "light");
}

function loadThemePreference() {
    const saved = localStorage.getItem("theme");
    const prefersDark = window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = saved === "dark" || (!saved && prefersDark);

    if (isDark) {
        document.body.classList.add("dark-mode");
        elements.themeToggle.checked = true;
    }
}

// ===== RESIZER =====
function startResize(e) {
    e.preventDefault();
    state.isResizing = true;
}

function handleResize(e) {
    if (!state.isResizing) return;
    const rect = elements.writingPage.getBoundingClientRect();
    const totalWidth = rect.width;
    let offset = e.clientX - rect.left;
    let leftPercent = (offset / totalWidth) * 100;
    leftPercent = Math.max(20, Math.min(80, leftPercent));
    const rightPercent = 100 - leftPercent;
    elements.pdfPreviewContainer.style.flex = `0 0 ${leftPercent}%`;
    elements.pageContainer.style.flex = `0 0 ${rightPercent}%`;
}

function stopResize() {
    state.isResizing = false;
}

// ===== START =====
init();
