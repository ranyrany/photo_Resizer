/**
 * Smart Image Resizer - Pure Client-Side Background Removal & Universal .env AI Module
 *
 * Features (100% Client-Side, Zero AI required):
 *  - Photoshop-style Magic Wand (Contiguous Flood-Fill with smooth alpha feathering)
 *  - Premiere Pro-style Color Key (Global color range removal with edge smoothing)
 *  - Manual Eraser Brush & Restore Brush (Layer-mask style pixel restoration)
 *  - One-click Auto Corner Background Removal
 *
 * Universal .env AI Key Support (In-memory only, zero server storage):
 *  - Google Gemini API Key (GEMINI_API_KEY / GOOGLE_API_KEY / auto-detected AIza... or AQ....)
 *    -> Stage 1: Gemini 2.5 Flash native 2D segmentation mask (100% original pixels preserved)
 *    -> Stage 2: Automatic fallback to Gemini 2.5 Flash Image chroma-key isolation
 *  - remove.bg API Key (REMOVE_BG_API_KEY / REMOVEBG_API_KEY)
 *  - PhotoRoom API Key (PHOTOROOM_API_KEY)
 *  - Clipdrop API Key (CLIPDROP_API_KEY)
 *  - OpenAI API Key (OPENAI_API_KEY / auto-detected sk-... + optional OPENAI_BASE_URL proxy)
 */

(function (global) {
  'use strict';

  // ========================================================
  // 1. Universal In-Memory .env Parser & Multi-Provider Manager
  // ========================================================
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

    // 1. Value-prefix auto-detection FIRST (handles users pasting Google/OpenAI keys under any variable name!)
    if (/^AIza[0-9A-Za-z\-_]{20,}$/.test(v) || /^AQ\.[0-9A-Za-z\-_]{15,}$/.test(v)) {
      return { id: 'gemini', name: 'Google Gemini', envKey: k, key: v, supported: true };
    }
    if (/^sk-[0-9A-Za-z\-_]{20,}$/.test(v)) {
      return { id: 'openai', name: 'OpenAI', envKey: k, key: v, supported: true };
    }

    // 2. Variable-name detection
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

  const EnvKeyManager = {
    keys: {},
    providers: [],
    selectedProviderId: null,
    fileName: '',

    parseEnvText(text) {
      const parsed = {};
      if (!text) return parsed;
      // Strip UTF-8 BOM if present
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

        // Handle quoted value (with optional trailing comment) or unquoted value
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

      // Detect all available providers (deduplicated by provider id)
      const byId = new Map();
      const entries = Object.entries(parsed);

      for (const [k, v] of entries) {
        if (k.includes('BASE_URL') || k.includes('ENDPOINT') || k.includes('MODEL')) continue;
        const detected = detectProviderFromEntry(k, v);
        if (detected && !byId.has(detected.id)) {
          byId.set(detected.id, detected);
        }
      }

      // Priority order: dedicated BG removers & browser-native Gemini first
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

    getKeyCount() {
      return Object.keys(this.keys).length;
    },

    getActiveProvider() {
      if (this.providers.length > 0) {
        const found = this.providers.find(p => p.id === this.selectedProviderId);
        return found || this.providers[0];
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

    /**
     * Call the selected AI provider directly from the browser
     * @param {Blob} imageBlob - Original image file/blob
     * @param {Function} onProgress - Optional status text callback
     */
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

      // Dedicated background removal APIs (remove.bg / PhotoRoom / Clipdrop)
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

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: formData
      });

      if (!response.ok) {
        let errText = '';
        try { errText = await response.text(); } catch (_) {}
        throw new Error(`${provider.name} API 오류 (${response.status}): ${errText.slice(0, 160) || 'API 키를 확인해 주세요.'}`);
      }

      const resultBlob = await response.blob();
      return { blob: resultBlob, providerName: provider.name };
    }
  };

  // ========================================================
  // 1-B. Google Gemini Background Removal Engine (2-Stage)
  //   Stage 1: gemini-2.5-flash native 2D segmentation mask (100% original pixels!)
  //   Stage 2: gemini-2.5-flash-image chroma-key cutout fallback
  // ========================================================
  function loadBlobAsImage(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지 디코딩 실패')); };
      img.src = url;
    });
  }

  function loadDataUrlAsImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('마스크 PNG 디코딩 실패'));
      img.src = dataUrl;
    });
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

  function extractJsonArray(text) {
    if (!text) return null;
    // Try extracting fenced ```json ... ``` block first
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

    // Fallback: Recover individual complete JSON objects even if the JSON array was truncated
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
    const textContent = parts.map(p => p.text || '').join('\n').trim();
    return textContent;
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
        console.warn(`[Gemini Seg attempt ${attempt + 1}] No JSON items. Snippet:`, textContent.slice(0, 260));
        continue;
      }

      const withMasks = items.filter(
        it => Array.isArray(it.box_2d) && it.box_2d.length === 4 && typeof it.mask === 'string' && it.mask.length > 20
      );
      if (withMasks.length === 0) {
        lastReason = 'PNG 마스크 데이터 미포함';
        console.warn(`[Gemini Seg attempt ${attempt + 1}] Items had no PNG mask:`, items.slice(0, 2));
        continue;
      }

      // Exclude masks explicitly labeled as background when foreground masks exist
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

    // 1. Build combined grayscale mask at original resolution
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
        const maskUrl = cleanMask.startsWith('data:')
          ? cleanMask
          : `data:image/png;base64,${cleanMask}`;
        const maskImg = await loadDataUrlAsImage(maskUrl);

        maskCtx.globalCompositeOperation = 'lighten';
        maskCtx.drawImage(maskImg, x0, y0, bw, bh);
        appliedMaskCount++;
      } catch (maskErr) {
        console.warn('Mask decode skip:', maskErr);
      }
    }

    if (appliedMaskCount === 0) {
      return { result: null, reason: '마스크 디코딩 실패' };
    }

    // 2. Apply mask alpha to 100% original pixels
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
      const prob = maskData[i]; // 0..255
      let alphaFactor;
      if (prob <= 70) {
        alphaFactor = 0;
      } else if (prob >= 185) {
        alphaFactor = 1;
      } else {
        alphaFactor = (prob - 70) / (185 - 70);
      }
      const nextA = Math.round(data[i + 3] * alphaFactor);
      data[i + 3] = nextA;
      if (nextA > 20) visiblePixels++;
    }

    // Sanity check: make sure mask wasn't completely blank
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
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE']
          }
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
      const genImg = await loadDataUrlAsImage(`data:${mime};base64,${imgPart.inlineData.data}`);

      const origW = origImg.naturalWidth || origImg.width;
      const origH = origImg.naturalHeight || origImg.height;
      const canvas = document.createElement('canvas');
      canvas.width = origW;
      canvas.height = origH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(genImg, 0, 0, origW, origH);

      const imgData = ctx.getImageData(0, 0, origW, origH);
      applyAutoCornerRemoval(imgData, 42, 14);
      ctx.putImageData(imgData, 0, 0);

      const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
      if (blob) {
        return { blob, providerName: `Google Gemini (${model})` };
      }
    }

    throw lastError || new Error('Google Gemini 배경 제거에 실패했습니다.');
  }

  async function removeBackgroundWithGemini(imageBlob, apiKey, onProgress) {
    const origImg = await loadBlobAsImage(imageBlob);
    const prepared = prepareResizedBase64(origImg, 800);

    let stage1Error = null;
    let stage1Reason = null;
    // Stage 1: Native segmentation mask (preserves 100% original pixels & works on free keys!)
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
      console.warn('Gemini segmentation fallback notice:', err.message);
    }

    // Stage 2: Dynamically discovered Gemini image model fallback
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

  // ========================================================
  // 1-C. OpenAI Background Removal Adapter (with clear CORS guidance)
  // ========================================================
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
    } catch (networkErr) {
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

  // ========================================================
  // 2. Pure Canvas Color-Key & Magic Wand Algorithms
  // ========================================================

  function colorDistance(r1, g1, b1, r2, g2, b2) {
    const rMean = (r1 + r2) * 0.5;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    const dist = Math.sqrt(
      (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
    );
    return dist / 3;
  }

  function applyMagicWand(imgData, startX, startY, tolerance, feather) {
    const { width, height, data } = imgData;
    const sx = Math.max(0, Math.min(width - 1, Math.floor(startX)));
    const sy = Math.max(0, Math.min(height - 1, Math.floor(startY)));
    const startIdx = (sy * width + sx) * 4;

    const targetR = data[startIdx];
    const targetG = data[startIdx + 1];
    const targetB = data[startIdx + 2];

    const totalPixels = width * height;
    const visited = new Uint8Array(totalPixels);
    const mask = new Uint8Array(totalPixels);
    const softLimit = tolerance + Math.max(0, feather) * 1.4;

    const stack = new Int32Array(totalPixels);
    let sp = 0;
    const seedPos = sy * width + sx;
    stack[sp++] = seedPos;
    visited[seedPos] = 1;

    let removedCount = 0;

    while (sp > 0) {
      const pos = stack[--sp];
      const p4 = pos * 4;
      const alpha = data[p4 + 3];
      const dist = colorDistance(data[p4], data[p4 + 1], data[p4 + 2], targetR, targetG, targetB);

      if (alpha === 0 || dist <= tolerance) {
        mask[pos] = 1;
        if (alpha > 0) {
          data[p4 + 3] = 0;
          removedCount++;
        }

        const x = pos % width;
        const y = (pos - x) / width;

        if (x > 0) {
          const left = pos - 1;
          if (!visited[left]) { visited[left] = 1; stack[sp++] = left; }
        }
        if (x + 1 < width) {
          const right = pos + 1;
          if (!visited[right]) { visited[right] = 1; stack[sp++] = right; }
        }
        if (y > 0) {
          const up = pos - width;
          if (!visited[up]) { visited[up] = 1; stack[sp++] = up; }
        }
        if (y + 1 < height) {
          const down = pos + width;
          if (!visited[down]) { visited[down] = 1; stack[sp++] = down; }
        }
      } else if (feather > 0 && dist <= softLimit) {
        const factor = (dist - tolerance) / (softLimit - tolerance);
        const newAlpha = Math.round(alpha * factor);
        if (newAlpha < alpha) {
          data[p4 + 3] = newAlpha;
          mask[pos] = 2;
        }
      }
    }

    if (feather > 0 && removedCount > 0) {
      smoothBorderPixels(imgData, mask, targetR, targetG, targetB, tolerance, feather);
    }

    return {
      removedCount,
      targetRgb: [targetR, targetG, targetB]
    };
  }

  function applyGlobalColorKey(imgData, targetRgb, tolerance, feather) {
    const { data } = imgData;
    const [tr, tg, tb] = targetRgb;
    const softLimit = tolerance + Math.max(0, feather) * 1.4;
    let removedCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha === 0) continue;

      const dist = colorDistance(data[i], data[i + 1], data[i + 2], tr, tg, tb);
      if (dist <= tolerance) {
        data[i + 3] = 0;
        removedCount++;
      } else if (feather > 0 && dist <= softLimit) {
        const factor = (dist - tolerance) / (softLimit - tolerance);
        const smooth = factor * factor * (3 - 2 * factor);
        const newAlpha = Math.round(alpha * smooth);
        if (newAlpha < alpha) {
          data[i + 3] = newAlpha;
        }
      }
    }

    return { removedCount, targetRgb };
  }

  function smoothBorderPixels(imgData, mask, tr, tg, tb, tolerance, feather) {
    const { width, height, data } = imgData;
    const outerLimit = tolerance + feather * 2.2;

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const pos = y * width + x;
        if (mask[pos] !== 0) continue;
        const p4 = pos * 4;
        if (data[p4 + 3] === 0) continue;

        const touchesRemoved =
          mask[pos - 1] === 1 ||
          mask[pos + 1] === 1 ||
          mask[pos - width] === 1 ||
          mask[pos + width] === 1;

        if (!touchesRemoved) continue;

        const dist = colorDistance(data[p4], data[p4 + 1], data[p4 + 2], tr, tg, tb);
        if (dist < outerLimit) {
          const ratio = Math.max(0, Math.min(1, (dist - tolerance * 0.8) / (outerLimit - tolerance * 0.8)));
          const newAlpha = Math.round(data[p4 + 3] * (0.25 + 0.75 * ratio));
          if (newAlpha < data[p4 + 3]) {
            data[p4 + 3] = newAlpha;
          }
        }
      }
    }
  }

  function applyAutoCornerRemoval(imgData, tolerance, feather) {
    const { width, height } = imgData;
    const corners = [
      [1, 1],
      [Math.max(0, width - 2), 1],
      [1, Math.max(0, height - 2)],
      [Math.max(0, width - 2), Math.max(0, height - 2)]
    ];

    let totalRemoved = 0;
    let mainRgb = [255, 255, 255];

    for (let i = 0; i < corners.length; i++) {
      const [cx, cy] = corners[i];
      const idx = (cy * width + cx) * 4;
      if (imgData.data[idx + 3] === 0) continue;
      const res = applyMagicWand(imgData, cx, cy, tolerance, feather);
      if (i === 0) mainRgb = res.targetRgb;
      totalRemoved += res.removedCount;
    }

    return { removedCount: totalRemoved, targetRgb: mainRgb };
  }

  function applyBrushStroke(workData, origData, x0, y0, x1, y1, radius, mode) {
    const { width, height, data } = workData;
    const orig = origData.data;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(1, radius * 0.25);
    const steps = Math.max(1, Math.ceil(dist / step));
    const rSq = radius * radius;
    const innerR = radius * 0.7;

    for (let s = 0; s <= steps; s++) {
      const cx = x0 + (dx * s) / steps;
      const cy = y0 + (dy * s) / steps;

      const minX = Math.max(0, Math.floor(cx - radius));
      const maxX = Math.min(width - 1, Math.ceil(cx + radius));
      const minY = Math.max(0, Math.floor(cy - radius));
      const maxY = Math.min(height - 1, Math.ceil(cy + radius));

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const ddx = px - cx;
          const ddy = py - cy;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 > rSq) continue;

          const p4 = (py * width + px) * 4;
          const d = Math.sqrt(d2);
          const strength = d <= innerR ? 1 : Math.max(0, 1 - (d - innerR) / (radius - innerR));

          if (mode === 'erase') {
            const curA = data[p4 + 3];
            const nextA = Math.round(curA * (1 - strength));
            if (nextA < curA) data[p4 + 3] = nextA;
          } else if (mode === 'restore') {
            data[p4] = orig[p4];
            data[p4 + 1] = orig[p4 + 1];
            data[p4 + 2] = orig[p4 + 2];
            const origA = orig[p4 + 3];
            const curA = data[p4 + 3];
            const nextA = Math.min(origA, Math.round(curA + (origA - curA) * strength));
            data[p4 + 3] = nextA;
          }
        }
      }
    }
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    );
  }

  global.BgRemoverEngine = {
    EnvKeyManager,
    colorDistance,
    applyMagicWand,
    applyGlobalColorKey,
    applyAutoCornerRemoval,
    applyBrushStroke,
    rgbToHex
  };
})(typeof window !== 'undefined' ? window : global);
