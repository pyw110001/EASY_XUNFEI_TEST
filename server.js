const express = require('express');
const fetch = require('node-fetch');
const FormData = require('form-data');
const multiparty = require('multiparty');
const WebSocket = require('ws');
const path = require('path');
const XfHelper = require('./xf-helper');

const app = express();
const expressWs = require('express-ws')(app);
const port = 3002;

// Verified credentials
const APP_ID = '293202d7';
const API_KEY = '330a4105ef7d5c2e3d0fee126fee4258';
const API_SECRET = 'YTkwYTRjYzg0YjIwYzY2MTMyN2ExYjRh';

const xf = new XfHelper(APP_ID, API_KEY, API_SECRET);

app.use(express.static('public'));
app.use(express.json());

// Avoid favicon 404
app.get('/favicon.ico', (req, res) => res.status(204).end());

/**
 * ASR: Upload file and start transcription
 */
app.post('/api/asr/upload', (req, res) => {
    const form = new multiparty.Form();
    form.parse(req, async (err, fields, files) => {
        if (err) return res.status(500).json({ error: err.message });
        try {
            const audioFile = files.audio[0];
            const host = 'upload-ost-api.xfyun.cn';
            const path = '/file/upload';
            const url = `https://${host}${path}`;
            const headers = xf.getAsrHeaders(host, path, 'POST');
            const xfForm = new FormData();
            xfForm.append('app_id', APP_ID);
            xfForm.append('request_id', Date.now().toString());
            xfForm.append('file', require('fs').createReadStream(audioFile.path));
            const response = await fetch(url, {
                method: 'POST',
                headers: { ...headers, ...xfForm.getHeaders() },
                body: xfForm
            });
            const result = await response.json();
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });
});

/**
 * ASR: Query status/result
 */
app.post('/api/asr/query', async (req, res) => {
    try {
        const { order_id } = req.body;
        const host = 'ost-api.xfyun.cn';
        const path = '/v2/ost/query';
        const url = `https://${host}${path}`;
        const headers = xf.getAsrHeaders(host, path, 'POST');
        const response = await fetch(url, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ app_id: APP_ID, order_id: order_id })
        });
        const result = await response.json();
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * ASR: Real-time Voice Dictation Proxy
 */
app.ws('/api/asr/realtime', (ws, req) => {
    console.log('Client requested RT-ASR WebSocket connection');
    const params = xf.getRtAsrAuthParams();
    const url = `wss://iat-api.xfyun.cn/v2/iat?authorization=${encodeURIComponent(params.authorization)}&date=${params.date}&host=${params.host}`;
    console.log('Connecting to Xunfei RT-ASR:', url);

    const xfWs = new WebSocket(url);
    let isFinished = false;
    let messageBuffer = [];

    xfWs.on('open', () => {
        console.log('Xunfei RT-ASR WebSocket opened');
        // Send buffered messages
        while (messageBuffer.length > 0) {
            const msg = messageBuffer.shift();
            xfWs.send(msg);
        }
    });

    xfWs.on('message', (data) => {
        const response = JSON.parse(data.toString());
        if (response.code !== 0) {
            console.log('Xunfei RT-ASR Response Error:', response);
        }
        ws.send(JSON.stringify(response));

        if (response.code === 0 && response.data && response.data.status === 2) {
            isFinished = true;
            xfWs.close();
            ws.close();
        } else if (response.code !== 0) {
            isFinished = true;
            xfWs.close();
            ws.close();
        }
    });

    xfWs.on('error', (err) => {
        console.error('Xunfei RT-ASR WS Error:', err);
        ws.send(JSON.stringify({ code: -1, message: err.message }));
        ws.close();
    });

    ws.on('message', (msg) => {
        if (xfWs.readyState === WebSocket.OPEN) {
            xfWs.send(msg);
        } else if (xfWs.readyState === WebSocket.CONNECTING) {
            messageBuffer.push(msg);
        }
    });

    ws.on('close', () => {
        if (!isFinished) xfWs.close();
    });
});

/**
 * TTS: Online Synthesis
 */
app.post('/api/tts', async (req, res) => {
    try {
        const { text } = req.body;
        if (!text) return res.status(400).json({ error: 'Text is required' });

        const params = xf.getTtsAuthParams();
        const url = `wss://tts-api.xfyun.cn/v2/tts?authorization=${params.authorization}&date=${params.date}&host=${params.host}`;

        const ws = new WebSocket(url);
        let audioData = [];
        let isFinished = false;

        ws.on('open', () => {
            const requestData = {
                common: { app_id: APP_ID },
                business: {
                    aue: 'lame', sfl: 1, vcn: 'xiaoyan', speed: 50, volume: 50, pitch: 50, bgs: 0, tte: 'UTF8'
                },
                data: {
                    status: 2,
                    text: Buffer.from(text).toString('base64')
                }
            };
            ws.send(JSON.stringify(requestData));
        });

        ws.on('message', (data) => {
            const response = JSON.parse(data.toString());
            if (response.code !== 0) {
                console.error('TTS Error from Xunfei:', response);
                ws.close();
                if (!isFinished) res.status(500).json({ error: response.message, code: response.code });
                isFinished = true;
                return;
            }
            if (response.data && response.data.audio) {
                audioData.push(Buffer.from(response.data.audio, 'base64'));
            }
            if (response.data.status === 2) {
                ws.close();
                const fullAudio = Buffer.concat(audioData);
                res.json({ audio: fullAudio.toString('base64') });
                isFinished = true;
            }
        });

        ws.on('error', (err) => {
            console.error('TTS WebSocket Error:', err);
            if (!isFinished) res.status(500).json({ error: err.message });
            isFinished = true;
        });
    } catch (error) {
        console.error('TTS Route Error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.listen(port, () => {
    console.log(`Xunfei Test Tool listening at http://localhost:${port}`);
});
