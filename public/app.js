function showTab(tabId) {
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));

    document.getElementById(tabId + '-tab').classList.add('active');
    event.currentTarget.classList.add('active');
}

// ASR Elements
const dropZone = document.getElementById('drop-zone');
const asrFile = document.getElementById('asr-file');
const fileName = document.getElementById('file-name');
const asrBtn = document.getElementById('asr-btn');
const asrResult = document.getElementById('asr-result');
const asrStatusContainer = document.getElementById('asr-status-container');
const asrStatusText = document.getElementById('asr-status-text');

// TTS Elements
const ttsText = document.getElementById('tts-text');
const ttsBtn = document.getElementById('tts-btn');
const ttsAudioContainer = document.getElementById('tts-audio-container');
const ttsPlayer = document.getElementById('tts-player');
const ttsError = document.getElementById('tts-error');

// Real-time ASR Elements
const rtAsrBtn = document.getElementById('rt-asr-btn');
const rtAsrResult = document.getElementById('rt-asr-result');
const rtAsrStatusContainer = document.getElementById('rt-asr-status-container');
const rtAsrStatusText = document.getElementById('rt-asr-status-text');

let isRecording = false;
let audioContext;
let processor;
let input;
let globalStream;
let rtWs;

/**
 * ASR Logic
 */
dropZone.onclick = () => asrFile.click();

asrFile.onchange = (e) => {
    if (e.target.files.length) {
        fileName.innerText = e.target.files[0].name;
    }
};

asrBtn.onclick = async () => {
    if (!asrFile.files.length) return alert('Please select an audio file');

    const file = asrFile.files[0];
    const formData = new FormData();
    formData.append('audio', file);

    asrBtn.disabled = true;
    asrStatusContainer.style.display = 'flex';
    asrStatusText.innerText = 'Uploading...';
    asrResult.innerText = 'Processing...';

    try {
        const uploadRes = await fetch('/api/asr/upload', {
            method: 'POST',
            body: formData
        });
        const uploadData = await uploadRes.json();

        if (uploadData.code !== 0) throw new Error(uploadData.message);

        const orderId = uploadData.data.url; // Xunfei ASR returns order_id in data.url for some reason in this specific API
        pollAsr(orderId);
    } catch (err) {
        asrResult.innerText = 'Error: ' + err.message;
        asrBtn.disabled = false;
        asrStatusContainer.style.display = 'none';
    }
};

async function pollAsr(orderId) {
    asrStatusText.innerText = 'Transcription in progress...';

    const check = async () => {
        try {
            const res = await fetch('/api/asr/query', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ order_id: orderId })
            });
            const data = await res.json();

            if (data.code !== 0) throw new Error(data.message);

            if (data.data.status === 4) { // Completed
                asrResult.innerText = data.data.result;
                asrStatusText.innerText = 'Completed';
                asrBtn.disabled = false;
            } else {
                setTimeout(check, 2000); // Poll every 2s
            }
        } catch (err) {
            asrResult.innerText = 'Polling Error: ' + err.message;
            asrBtn.disabled = false;
        }
    };
    check();
}

/**
 * TTS Logic
 */
ttsBtn.onclick = async () => {
    const text = ttsText.value.trim();
    if (!text) return alert('Please enter some text');

    ttsBtn.disabled = true;
    ttsError.innerText = '';
    ttsAudioContainer.style.display = 'none';

    try {
        const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });
        const data = await res.json();

        if (data.error) throw new Error(data.error);

        const blob = b64toBlob(data.audio, 'audio/mpeg');
        const url = URL.createObjectURL(blob);
        ttsPlayer.src = url;
        ttsAudioContainer.style.display = 'block';
        ttsPlayer.play();
    } catch (err) {
        ttsError.innerText = 'Error: ' + err.message;
    } finally {
        ttsBtn.disabled = false;
    }
};

/**
 * Real-time ASR Logic
 */
rtAsrBtn.onclick = () => {
    if (isRecording) {
        stopRecording();
    } else {
        startRecording();
    }
};

async function startRecording() {
    try {
        globalStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });

        await audioContext.audioWorklet.addModule('recorder-worker.js');
        const recorderNode = new AudioWorkletNode(audioContext, 'recorder-processor');

        input = audioContext.createMediaStreamSource(globalStream);
        input.connect(recorderNode);
        recorderNode.connect(audioContext.destination);

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        rtWs = new WebSocket(`${protocol}//${window.location.host}/api/asr/realtime`);

        rtWs.onopen = () => {
            console.log('RT-ASR WebSocket connection established');
            const params = {
                common: { app_id: '293202d7' },
                business: {
                    language: 'zh_cn',
                    domain: 'iat',
                    accent: 'mandarin',
                    vad_eos: 5000
                },
                data: {
                    status: 0,
                    format: 'audio/L16;rate=16000',
                    encoding: 'raw'
                }
            };
            rtWs.send(JSON.stringify(params));
        };

        rtWs.onmessage = (e) => {
            const res = JSON.parse(e.data);
            if (res.code !== 0) {
                console.error('RT-ASR Error from Xunfei:', res);
                rtAsrResult.innerText = 'Error: ' + res.message + ' (Code: ' + res.code + ')';
                stopRecording();
                return;
            }

            if (res.data && res.data.result) {
                handleAsrResult(res.data.result);
            }
        };

        rtWs.onerror = (e) => {
            console.error('RT-ASR WebSocket Client Error:', e);
            rtAsrResult.innerText = 'WebSocket Error: Connection failed. Check server logs.';
            stopRecording();
        };

        rtWs.onclose = () => {
            console.log('RT-ASR WebSocket Client Closed');
            if (isRecording) stopRecording();
        };

        recorderNode.port.onmessage = (e) => {
            if (rtWs && rtWs.readyState === WebSocket.OPEN) {
                const inputData = e.data;
                const pcmData = floatTo16BitPCM(inputData);
                const base64Data = arrayBufferToBase64(pcmData);

                if (base64Data) {
                    rtWs.send(JSON.stringify({
                        data: {
                            status: 1,
                            format: 'audio/L16;rate=16000',
                            encoding: 'raw',
                            audio: base64Data
                        }
                    }));
                }
            }
        };

        isRecording = true;
        rtAsrBtn.innerText = '⏹️ Stop Recording';
        rtAsrBtn.classList.add('recording');
        rtAsrStatusContainer.style.display = 'flex';
        rtAsrResult.innerText = '';

    } catch (err) {
        console.error('Microphone/Audio Error:', err);
        alert('Could not access microphone: ' + err.message);
    }
}

function stopRecording() {
    if (rtWs && rtWs.readyState === WebSocket.OPEN) {
        rtWs.send(JSON.stringify({ data: { status: 2 } }));
    }

    // Disconnect and close context
    if (audioContext) audioContext.close();
    if (globalStream) globalStream.getTracks().forEach(t => t.stop());

    isRecording = false;
    rtAsrBtn.innerText = '🎤 Start Recording';
    rtAsrBtn.classList.remove('recording');
    rtAsrStatusContainer.style.display = 'none';
}

function handleAsrResult(result) {
    // Xunfei returns hierarchical result structure
    let text = "";
    let ws = result.ws;
    for (let i = 0; i < ws.length; i++) {
        let items = ws[i].cw;
        for (let j = 0; j < items.length; j++) {
            text += items[j].w;
        }
    }

    if (result.pgs === 'rpl') { // replace previous result (intermediate)
        rtAsrResult.innerText = text;
    } else {
        rtAsrResult.innerText += text;
    }
}

function floatTo16BitPCM(input) {
    const buffer = new ArrayBuffer(input.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < input.length; i++) {
        const s = Math.max(-1, Math.min(1, input[i]));
        view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return buffer;
}

function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
}

function b64toBlob(b64Data, contentType = '', sliceSize = 512) {
    const byteCharacters = atob(b64Data);
    const byteArrays = [];
    for (let offset = 0; offset < byteCharacters.length; offset += sliceSize) {
        const slice = byteCharacters.slice(offset, offset + sliceSize);
        const byteNumbers = new Array(slice.length);
        for (let i = 0; i < slice.length; i++) {
            byteNumbers[i] = slice.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        byteArrays.push(byteArray);
    }
    return new Blob(byteArrays, { type: contentType });
}
