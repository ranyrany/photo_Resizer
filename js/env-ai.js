/**
 * Smart Image Resizer - Universal .env Key Manager & Optional AI BG Removal Adapters
 * In-memory only (zero server/disk persistence):
 *  - Auto-detects Google Gemini (AIza... / AQ....), remove.bg, PhotoRoom, Clipdrop, OpenAI
 *  - Gemini 2-stage pipeline: 2.5 Flash segmentation -> dynamic image model fallback
 */

(function (global) {
  'use strict';

  const PLACEHOLDER_PATTERNS = [
    /^여기에/i,
    /^your[_-]?/i,
    /^insert[_-]?/i,
    /^replace[_-]?/i,
    /^xxx+$/i,
    /^example/i
  ];

  function isPlaceholderValue(val) {
    if (!val || val.length < 8) return true;
    return PLACEHOLDER_PATTERNS.some(rx => rx.test(val.trim()));
  }

  function detectProviderFromEntry(keyName, value) {
    const k = keyName.toUpperCase();
    const v = value.trim();
    if (isPlaceholderValue(v)) return null;

    if (/^AIza[0-9A-Za-z\-_]{20,}$/.test(v) || /^AQ\.[0-9A-Za-z\-_]{15,}$/.test(v)) {
      return { id: 'gemini', name: 'Google Gemini', envKey: k, key: v, supported: true };
    }
    if (/^sk-[0-9A-Za-z\-_]{20,}$/.test(v)) {
      return { id: 'openai', name: 'OpenAI', envKey: k, key: v, supported: true };
    }

    if (k.includes('GEMINI') || k.includes('GOOGLE') || k.includes('GENAI')) {
      return { id: 'gemini', name: 'Google Gemini', envKey: k, key: v, supported: true };
    }
    if (k.includes('REMOVE_BG') || k.includes('REMOVEBG')) {
      return { id: 'removebg', name: 'remove.bg', envKey: k, key: v, supported: true };
    }
    if (k.includes('PHOTOROOM')) {
      return { id: 'photoroom', name: 'PhotoRoom', envKey: k, key: v, supported: true };
    }
    if (k.includes('CLIPDROP')) {
      return { id: 'clipdrop', name: 'Clipdrop', envKey: k, key: v, supported: true };
    }
    if (k.includes('OPENAI')) {
      return { id: 'openai', name: 'OpenAI', envKey: k, key: v, supported: true };
    }

    return null;
  }

  function extractJsonArray(text) {
    if (!text) return null;
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const cleaned = (fenceMatch ? fenceMatch[1] : text).trim();
    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.masks)) return parsed.masks;
      if (parsed && Array.isArray(parsed.objects)) return parsed.objects;
    } catch (_) {
      const start = cleaned.indexOf('[');
      const end = cleaned.lastIndexOf(']');
      if (start !== -1 && end > start) {
        try {
          const parsed = JSON.parse(cleaned.slice(start, end + 1));
          if (Array.isArray(parsed)) return parsed;
        } catch (__) {}
      }
    }

    const recovered = [];
    const objRegex = /\{[^{}]*"box_2d"\s*:\s*\[[^\]]+\][^{}]*"mask"\s*:\s*"[^"]+"[^{}]*\}|\{[^{}]*"mask"\s*:\s*"[^"]+"[^{}]*"box_2d"\s*:\s*\[[^\]]+\][^{}]*\}/g;
    let m;
    while ((m = objRegex.exec(text)) !== null) {
      try {
        const obj = JSON.parse(m[0]);
        if (obj && Array.isArray(obj.box_2d) && typeof obj.mask === 'string') {
          recovered.push(obj);
        }
      } catch (__) {}
    }
    return recovered.length > 0 ? recovered : null;
  }

  function prepareResizedBase64(img, maxDim = 800) {
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const w = Math.max(1, Math.round(origW * scale));
    const h = Math.max(1, Math.round(origH * scale));

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = c.toDataURL('image/jpeg', 0.92);
    return {
      base64: dataUrl.split(',')[1],
      mimeType: 'image/jpeg',
      w,
      h
    };
  }

  async function callGeminiSegmentationOnce(prepared, apiKey, prompt) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: prepared.mimeType, data: prepared.base64 } },
              { text: prompt }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 8192,
          thinkingConfig: { thinkingBudget: 0 }
        }
      })
    });

    if (!resp.ok) {
      let errMsg = '';
      try {
        const j = await resp.json();
        errMsg = j?.error?.message || JSON.stringify(j);
      } catch (_) {}
      const err = new Error(`Gemini 2.5 Flash 오류 (${resp.status}): ${errMsg.slice(0, 180)}`);
      err.status = resp.status;
      throw err;
    }

    const json = await resp.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    return parts.map(p => p.text || '').join('\n').trim();
  }

  async function tryGeminiSegmentation(origImg, prepared, apiKey, onProgress) {
    const prompts = [
      'Give the segmentation masks for the main foreground subject. Output a JSON list of segmentation masks where each entry contains the 2D bounding box in the key "box_2d", the segmentation mask in key "mask", and the text label in the key "label". Use descriptive labels.',
      'Give the segmentation masks for the objects. Output a JSON list of segmentation masks where each entry contains the 2D bounding box in the key "box_2d", the segmentation mask in key "mask", and the text label in the key "label". Use descriptive labels.'
    ];

    let validMasks = [];
    let lastReason = '마스크 응답 없음';

    for (let attempt = 0; attempt < prompts.length; attempt++) {
      onProgress(
        attempt === 0
          ? 'Google Gemini 2.5 Flash가 피사체 윤곽(마스크)을 추출 중...'
          : 'Google Gemini 2.5 Flash로 피사체 윤곽 재분석 중...'
      );

      const textContent = await callGeminiSegmentationOnce(prepared, apiKey, prompts[attempt]);
      const items = extractJsonArray(textContent);

      if (!items || items.length === 0) {
        lastReason = '마스크 JSON 미반환';
        continue;
      }

      const withMasks = items.filter(
        it => Array.isArray(it.box_2d) && it.box_2d.length === 4 && typeof it.mask === 'string' && it.mask.length > 20
      );
      if (withMasks.length === 0) {
        lastReason = 'PNG 마스크 데이터 미포함';
        continue;
      }

      const nonBg = withMasks.filter(it => !/^\s*(white\s+|plain\s+|solid\s+)?background\s*$/i.test(String(it.label || '')));
      validMasks = nonBg.length > 0 ? nonBg : withMasks;
      break;
    }

    if (validMasks.length === 0) {
      return { result: null, reason: lastReason };
    }

    onProgress('피사체 마스크를 원본 해상도에 정밀 합성 중...');

    const origW = origImg.naturalWidth || origImg.width;
    const origH = origImg.naturalHeight || origImg.height;

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = origW;
    maskCanvas.height = origH;
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
    maskCtx.fillStyle = '#000000';
    maskCtx.fillRect(0, 0, origW, origH);
    maskCtx.imageSmoothingEnabled = true;
    maskCtx.imageSmoothingQuality = 'high';

    let appliedMaskCount = 0;
    for (const item of validMasks) {
      try {
        const [ymin, xmin, ymax, xmax] = item.box_2d;
        const x0 = Math.max(0, Math.round((xmin / 1000) * origW));
        const y0 = Math.max(0, Math.round((ymin / 1000) * origH));
        const x1 = Math.min(origW, Math.round((xmax / 1000) * origW));
        const y1 = Math.min(origH, Math.round((ymax / 1000) * origH));
        const bw = x1 - x0;
        const bh = y1 - y0;
        if (bw <= 2 || bh <= 2) continue;

        const cleanMask = item.mask.replace(/\s+/g, '');
        const maskUrl = cleanMask.startsWith('data:') ? cleanMask : `data:image/png;base64,${cleanMask}`;
        const maskImg = await global.ResizerUtils.loadImageFromDataUrl(maskUrl);

        maskCtx.globalCompositeOperation = 'lighten';
        maskCtx.drawImage(maskImg, x0, y0, bw, bh);
        appliedMaskCount++;
      } catch (_) {}
    }

    if (appliedMaskCount === 0) {
      return { result: null, reason: '마스크 디코딩 실패' };
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = origW;
    outCanvas.height = origH;
    const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
    outCtx.drawImage(origImg, 0, 0, origW, origH);

    const outImgData = outCtx.getImageData(0, 0, origW, origH);
    const maskData = maskCtx.getImageData(0, 0, origW, origH).data;
    const data = outImgData.data;

    let visiblePixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      const prob = maskData[i];
      let alphaFactor;
      if (prob <= 70) alphaFactor = 0;
      else if (prob >= 185) alphaFactor = 1;
      else alphaFactor = (prob - 70) / (185 - 70);

      const nextA = Math.round(data[i + 3] * alphaFactor);
      data[i + 3] = nextA;
      if (nextA > 20) visiblePixels++;
    }

    if (visiblePixels < origW * origH * 0.005) {
      return { result: null, reason: '유효 피사체 영역이 너무 작음' };
    }

    outCtx.putImageData(outImgData, 0, 0);
    const blob = await new Promise(res => outCanvas.toBlob(res, 'image/png'));
    return blob
      ? { result: { blob, providerName: 'Google Gemini (2.5 Flash)' }, reason: null }
      : { result: null, reason: 'PNG 생성 실패' };
  }

  async function discoverGeminiImageModels(apiKey) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      if (!resp.ok) return ['gemini-2.5-flash-image'];
      const json = await resp.json();
      const models = (json.models || [])
        .filter(
          m =>
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent') &&
            /gemini.*image/i.test(m.name)
        )
        .map(m => m.name.replace(/^models\//, ''));
      return models.length > 0 ? models : ['gemini-2.5-flash-image'];
    } catch (_) {
      return ['gemini-2.5-flash-image'];
    }
  }

  async function tryGeminiImageChromaCutout(origImg, prepared, apiKey, onProgress) {
    onProgress('사용 가능한 Gemini 이미지 모델을 확인 중...');
    const models = await discoverGeminiImageModels(apiKey);
    let lastError = null;

    for (const model of models) {
      onProgress(`Google Gemini (${model})로 배경 분리 중...`);
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const prompt =
        'Remove the entire background of this image and replace the background with a solid, completely flat, uniform bright magenta color (#FF00FF). ' +
        'Keep the foreground subject 100% identical, crisp, and unaltered in the exact same position and scale. ' +
        'Do not add shadows, gradients, checkerboards, or artifacts on the #FF00FF magenta background.';

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: prepared.mimeType, data: prepared.base64 } },
                { text: prompt }
              ]
            }
          ],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
        })
      });

      if (!resp.ok) {
        let msg = '';
        try {
          const j = await resp.json();
          msg = j?.error?.message || JSON.stringify(j);
        } catch (_) {}
        if (resp.status === 402 || /credits are depleted|billing/i.test(msg)) {
          throw new Error(
            'Google AI Studio 크레딧/결제 잔액이 소진되었습니다 (402). https://ai.studio/projects 에서 결제 상태를 확인해 주세요.'
          );
        }
        if (resp.status === 429) {
          lastError = new Error(
            `Gemini 이미지 생성 모델(${model})은 현재 무료 키의 할당량이 0이거나 초과되었습니다 (429). 마술봉/컬러키를 사용하거나 remove.bg 무료 키를 권장합니다.`
          );
          continue;
        }
        lastError = new Error(`Gemini ${model} 오류 (${resp.status}): ${msg.slice(0, 150)}`);
        if (resp.status === 401 || resp.status === 403) throw lastError;
        continue;
      }

      const json = await resp.json();
      const parts = json?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find(p => p.inlineData && p.inlineData.data);
      if (!imgPart) {
        lastError = new Error('Gemini 응답에 이미지 데이터가 포함되지 않았습니다.');
        continue;
      }

      onProgress('크로마키 배경을 투명 PNG로 변환 중...');
      const mime = imgPart.inlineData.mimeType || 'image/png';
      const genImg = await global.ResizerUtils.loadImageFromDataUrl(`data:${mime};base64,${imgPart.inlineData.data}`);

      const origW = origImg.naturalWidth || origImg.width;
      const origH = origImg.naturalHeight || origImg.height;
      const canvas = document.createElement('canvas');
      canvas.width = origW;
      canvas.height = origH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(genImg, 0, 0, origW, origH);

      const imgData = ctx.getImageData(0, 0, origW, origH);
      global.BgEngine.applyAutoCornerRemoval(imgData, 42, 14);
      ctx.putImageData(imgData, 0, 0);

      const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
      if (blob) {
        return { blob, providerName: `Google Gemini (${model})` };
      }
    }

    throw lastError || new Error('Google Gemini 배경 제거에 실패했습니다.');
  }

  async function removeBackgroundWithGemini(imageBlob, apiKey, onProgress) {
    const origImg = await global.ResizerUtils.loadImageFromBlob(imageBlob);
    const prepared = prepareResizedBase64(origImg, 800);

    let stage1Error = null;
    let stage1Reason = null;
    try {
      const seg = await tryGeminiSegmentation(origImg, prepared, apiKey, onProgress);
      if (seg && seg.result) return seg.result;
      stage1Reason = seg ? seg.reason : '마스크 없음';
    } catch (err) {
      if (err.status === 402 || /credits are depleted|billing/i.test(err.message)) {
        throw new Error(
          'Google AI Studio 결제/선불 크레딧이 소진되어 무료 호출도 차단되었습니다 (402). https://ai.studio/projects 에서 새 무료 프로젝트를 만들어 키를 발급하거나 remove.bg 무료 키를 사용해 주세요.'
        );
      }
      if (err.status === 401 || err.status === 403 || /API key not valid/i.test(err.message)) {
        throw new Error(`Google API 키 인증 실패: ${err.message}`);
      }
      stage1Error = err;
    }

    try {
      return await tryGeminiImageChromaCutout(origImg, prepared, apiKey, onProgress);
    } catch (stage2Err) {
      if (stage1Error && stage1Error.status === 429) {
        throw new Error('Google Gemini 무료 호출 한도 초과 (429): 잠시 후 다시 시도해 주세요.');
      }
      if (stage1Reason && /402|크레딧|결제|429/.test(stage2Err.message)) {
        throw new Error(
          `무료 Gemini 2.5 Flash가 이 이미지의 피사체 마스크를 찾지 못했습니다 (${stage1Reason}). 단색·로고 이미지는 '🪄 마술봉' 또는 '⚡ 모서리 자동 지우기'가 훨씬 정확하며, 인물·복잡한 사진은 유료 크레딧 또는 remove.bg 무료 키(월 50회)를 권장합니다.`
        );
      }
      throw stage2Err;
    }
  }

  async function removeBackgroundWithOpenAI(imageBlob, apiKey, baseUrl, onProgress) {
    onProgress('OpenAI 이미지 모델로 배경 제거 요청 중...');
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const formData = new FormData();
    formData.append('model', 'gpt-image-1');
    formData.append('image', imageBlob, 'image.png');
    formData.append('prompt', 'Remove the background completely and isolate only the main foreground subject with a clean transparent background.');
    formData.append('background', 'transparent');
    formData.append('output_format', 'png');

    let response;
    try {
      response = await fetch(`${cleanBase}/images/edits`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: formData
      });
    } catch (_) {
      throw new Error(
        'OpenAI API는 보안 정책(CORS)상 브라우저 직접 호출을 차단합니다. Google Gemini(GEMINI_API_KEY) 또는 remove.bg 키를 사용하시거나, .env에 OPENAI_BASE_URL 프록시 주소를 설정해 주세요.'
      );
    }

    if (!response.ok) {
      let errText = '';
      try { errText = await response.text(); } catch (_) {}
      throw new Error(`OpenAI API 오류 (${response.status}): ${errText.slice(0, 150)}`);
    }

    const json = await response.json();
    const b64 = json?.data?.[0]?.b64_json;
    if (!b64) throw new Error('OpenAI 응답에서 이미지 데이터를 찾지 못했습니다.');

    const binStr = atob(b64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    return { blob: new Blob([bytes], { type: 'image/png' }), providerName: 'OpenAI' };
  }

  const EnvAIManager = {
    keys: {},
    providers: [],
    selectedProviderId: null,
    fileName: '',

    parseEnvText(text) {
      const parsed = {};
      if (!text) return parsed;
      const cleanText = text.replace(/^\uFEFF/, '');
      const lines = cleanText.split(/\r?\n/);

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx === -1) continue;

        let key = line.slice(0, eqIdx).trim();
        if (key.startsWith('export ')) key = key.slice(7).trim();
        let val = line.slice(eqIdx + 1).trim();

        if (val.startsWith('"')) {
          const endQuote = val.indexOf('"', 1);
          val = endQuote !== -1 ? val.slice(1, endQuote) : val.slice(1);
        } else if (val.startsWith("'")) {
          const endQuote = val.indexOf("'", 1);
          val = endQuote !== -1 ? val.slice(1, endQuote) : val.slice(1);
        } else {
          const hashIdx = val.indexOf(' #');
          if (hashIdx !== -1) val = val.slice(0, hashIdx).trim();
        }

        val = val.trim();
        if (key && val) {
          parsed[key.toUpperCase()] = val;
        }
      }
      return parsed;
    },

    loadFromText(text, fileName = '.env') {
      const parsed = this.parseEnvText(text);
      this.keys = parsed;
      this.fileName = fileName;

      const byId = new Map();
      for (const [k, v] of Object.entries(parsed)) {
        if (k.includes('BASE_URL') || k.includes('ENDPOINT') || k.includes('MODEL')) continue;
        const detected = detectProviderFromEntry(k, v);
        if (detected && !byId.has(detected.id)) {
          byId.set(detected.id, detected);
        }
      }

      const priority = ['gemini', 'removebg', 'photoroom', 'clipdrop', 'openai'];
      this.providers = Array.from(byId.values()).sort(
        (a, b) => priority.indexOf(a.id) - priority.indexOf(b.id)
      );
      this.selectedProviderId = this.providers.length > 0 ? this.providers[0].id : null;
      return this.getActiveProvider();
    },

    setSelectedProvider(providerId) {
      if (this.providers.some(p => p.id === providerId)) {
        this.selectedProviderId = providerId;
      }
    },

    getAllProviders() {
      return this.providers.slice();
    },

    clear() {
      this.keys = {};
      this.providers = [];
      this.selectedProviderId = null;
      this.fileName = '';
    },

    getActiveProvider() {
      if (this.providers.length > 0) {
        return this.providers.find(p => p.id === this.selectedProviderId) || this.providers[0];
      }
      const otherKeys = Object.keys(this.keys);
      if (otherKeys.length > 0) {
        return {
          id: 'other',
          name: otherKeys[0],
          key: this.keys[otherKeys[0]],
          supported: false,
          allKeys: otherKeys
        };
      }
      return null;
    },

    async removeBackgroundWithAI(imageBlob, onProgress = () => {}) {
      const provider = this.getActiveProvider();
      if (!provider || !provider.supported) {
        throw new Error(
          '지원되는 AI API 키가 없습니다. .env 파일에 GEMINI_API_KEY, REMOVE_BG_API_KEY, PHOTOROOM_API_KEY, CLIPDROP_API_KEY 중 하나를 입력해 주세요.'
        );
      }

      if (provider.id === 'gemini') {
        return await removeBackgroundWithGemini(imageBlob, provider.key, onProgress);
      }

      if (provider.id === 'openai') {
        const baseUrl = this.keys.OPENAI_BASE_URL || 'https://api.openai.com/v1';
        return await removeBackgroundWithOpenAI(imageBlob, provider.key, baseUrl, onProgress);
      }

      onProgress(`${provider.name} AI 서버로 전송 중...`);
      const formData = new FormData();
      let endpoint = '';
      let headers = {};

      if (provider.id === 'removebg') {
        endpoint = 'https://api.remove.bg/v1.0/removebg';
        headers = { 'X-Api-Key': provider.key };
        formData.append('image_file', imageBlob, 'image.png');
        formData.append('size', 'auto');
      } else if (provider.id === 'photoroom') {
        endpoint = 'https://sdk.photoroom.com/v1/segment';
        headers = { 'x-api-key': provider.key };
        formData.append('image_file', imageBlob, 'image.png');
      } else if (provider.id === 'clipdrop') {
        endpoint = 'https://clipdrop-api.co/remove-background/v1';
        headers = { 'x-api-key': provider.key };
        formData.append('image_file', imageBlob, 'image.png');
      }

      const response = await fetch(endpoint, { method: 'POST', headers, body: formData });
      if (!response.ok) {
        let errText = '';
        try { errText = await response.text(); } catch (_) {}
        throw new Error(`${provider.name} API 오류 (${response.status}): ${errText.slice(0, 160) || 'API 키를 확인해 주세요.'}`);
      }

      return { blob: await response.blob(), providerName: provider.name };
    },

    extractJsonArray
  };

  global.EnvAIManager = EnvAIManager;
})(typeof window !== 'undefined' ? window : global);
