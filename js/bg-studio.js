/**
 * Smart Image Resizer - Background Removal Studio & .env Modal UI Controller
 * Coordinates interactive canvas editing (Magic Wand, Color Key, Brush, Undo)
 * and personal .env AI key management without coupling to main resizer logic.
 */

(function (global) {
  'use strict';

  function createController() {
    const utils = global.ResizerUtils;
    const bgEngine = global.BgEngine;
    const envMgr = global.EnvAIManager;

    let onApplyCallback = null;

    // .env Modal DOM
    let envFileInput, headerEnvBtn, headerEnvLabel;
    let envModal, envModalBackdrop, envModalCloseBtn;
    let envStatusBadge, envCurrentStatusText, envProviderSelectWrap, envProviderSelect;
    let btnTriggerEnvUpload, btnClearEnvKey, btnDownloadEnvSample;
    let studioEnvStatusPill, studioEnvLoadBtn, studioAiRemoveBtn;

    // BG Studio Modal DOM
    let bgStudioModal, bgStudioBackdrop, bgStudioCloseBtn;
    let bgStudioFileName, bgStudioResBadge, bgCanvasViewport, bgStudioCanvas;
    let bgCanvasLoading, bgCanvasLoadingText, bgHintText;
    let bgBgChips, bgToolBtns, bgCompareBtn, bgUndoBtn, bgResetBtn, bgAutoCornerBtn;
    let bgPickedSwatch, bgPickedHex, bgColorKeySliders, bgBrushSliderWrap;
    let bgToleranceRange, bgToleranceVal, bgFeatherRange, bgFeatherVal;
    let bgBrushSizeRange, bgBrushSizeVal;
    let bgAutoTransparentCheck, bgDownloadPngBtn, bgApplyToJobBtn;

    const state = {
      job: null,
      ctx: null,
      origImageData: null,
      workImageData: null,
      undoStack: [],
      tool: 'wand',
      tolerance: 32,
      feather: 10,
      brushSize: 24,
      lastActionBase: null,
      lastAction: null,
      isDrawing: false,
      lastBrushPt: null
    };

    // --------------------------------------------------------
    // .env Modal UI
    // --------------------------------------------------------
    function updateEnvStatusUI() {
      if (!envMgr) return;
      const provider = envMgr.getActiveProvider();
      const allProviders = envMgr.getAllProviders();

      if (envProviderSelectWrap && envProviderSelect) {
        if (allProviders.length > 1) {
          envProviderSelectWrap.style.display = 'flex';
          envProviderSelect.innerHTML = allProviders
            .map(
              p =>
                `<option value="${p.id}" ${provider && p.id === provider.id ? 'selected' : ''}>${utils.escapeHtml(p.name)} (${utils.escapeHtml(p.envKey)})</option>`
            )
            .join('');
        } else {
          envProviderSelectWrap.style.display = 'none';
        }
      }

      if (provider && provider.supported) {
        headerEnvBtn?.classList.add('connected');
        if (headerEnvLabel) headerEnvLabel.textContent = `AI 키 적용 (${provider.name})`;
        if (envStatusBadge) envStatusBadge.textContent = `✅ ${provider.name} 연결됨`;
        if (envCurrentStatusText) {
          const extra = allProviders.length > 1 ? ` (총 ${allProviders.length}개 AI 키 감지됨)` : '';
          envCurrentStatusText.innerHTML = `✅ <strong>${utils.escapeHtml(envMgr.fileName)}</strong>에서 <strong>${utils.escapeHtml(provider.name)}</strong> 키(<code>${utils.escapeHtml(provider.envKey)}</code>)가 자동 감지되어 적용되었습니다.${extra}`;
        }
        if (btnClearEnvKey) btnClearEnvKey.style.display = 'inline-flex';
        if (studioEnvStatusPill) {
          studioEnvStatusPill.textContent = `${provider.name} 연결됨`;
          studioEnvStatusPill.classList.add('connected');
        }
        if (studioAiRemoveBtn) {
          studioAiRemoveBtn.disabled = false;
          studioAiRemoveBtn.title = `${provider.name} API로 배경을 자동 제거합니다`;
        }
      } else if (provider && !provider.supported) {
        headerEnvBtn?.classList.remove('connected');
        if (headerEnvLabel) headerEnvLabel.textContent = '.env 키 확인 필요';
        if (envStatusBadge) envStatusBadge.textContent = '⚠️ 지원 키 없음';
        if (envCurrentStatusText) {
          envCurrentStatusText.innerHTML = `⚠️ <strong>${utils.escapeHtml(envMgr.fileName)}</strong>에서 키(${utils.escapeHtml(provider.allKeys.join(', '))})를 읽었으나, 유효한 AI API 키 형식을 찾지 못했습니다. (<code>GEMINI_API_KEY</code>, <code>GOOGLE_API_KEY</code>, <code>REMOVE_BG_API_KEY</code>, <code>PHOTOROOM_API_KEY</code>, <code>CLIPDROP_API_KEY</code> 지원)`;
        }
        if (btnClearEnvKey) btnClearEnvKey.style.display = 'inline-flex';
        if (studioEnvStatusPill) {
          studioEnvStatusPill.textContent = '지원 키 없음';
          studioEnvStatusPill.classList.remove('connected');
        }
        if (studioAiRemoveBtn) studioAiRemoveBtn.disabled = true;
      } else {
        headerEnvBtn?.classList.remove('connected');
        if (headerEnvLabel) headerEnvLabel.textContent = '.env 적용';
        if (envStatusBadge) envStatusBadge.textContent = '미연결 (무료 컬러키 모드)';
        if (envCurrentStatusText) {
          envCurrentStatusText.textContent = '적용된 .env 파일이 없습니다. (AI 없이 마술봉/컬러키로 무료 사용 가능)';
        }
        if (btnClearEnvKey) btnClearEnvKey.style.display = 'none';
        if (studioEnvStatusPill) {
          studioEnvStatusPill.textContent = '미연결';
          studioEnvStatusPill.classList.remove('connected');
        }
        if (studioAiRemoveBtn) studioAiRemoveBtn.disabled = true;
      }
    }

    function openEnvModal() {
      if (!envModal) return;
      updateEnvStatusUI();
      envModal.classList.add('active');
      document.body.style.overflow = 'hidden';
    }

    function closeEnvModal() {
      if (!envModal) return;
      envModal.classList.remove('active');
      if (!bgStudioModal || !bgStudioModal.classList.contains('active')) {
        document.body.style.overflow = '';
      }
    }

    // --------------------------------------------------------
    // Background Removal Studio UI
    // --------------------------------------------------------
    function pushUndoState(snapshot) {
      state.undoStack.push(utils.cloneImageData(snapshot));
      if (state.undoStack.length > 15) state.undoStack.shift();
      if (bgUndoBtn) bgUndoBtn.disabled = state.undoStack.length === 0;
    }

    function renderCanvas(dataToDraw = state.workImageData) {
      if (!state.ctx || !dataToDraw) return;
      state.ctx.putImageData(dataToDraw, 0, 0);
    }

    function setLoading(show, msg = '처리 중...') {
      if (!bgCanvasLoading) return;
      bgCanvasLoading.style.display = show ? 'flex' : 'none';
      if (bgCanvasLoadingText) bgCanvasLoadingText.textContent = msg;
    }

    function updatePickedColorDisplay(rgb) {
      if (!rgb) return;
      const hex = utils.rgbToHex(rgb[0], rgb[1], rgb[2]);
      if (bgPickedSwatch) bgPickedSwatch.style.background = hex;
      if (bgPickedHex) bgPickedHex.textContent = hex;
    }

    function updateToolUI() {
      bgToolBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tool === state.tool);
      });
      const isBrush = state.tool === 'erase' || state.tool === 'restore';
      if (bgColorKeySliders) bgColorKeySliders.style.display = isBrush ? 'none' : 'block';
      if (bgBrushSliderWrap) bgBrushSliderWrap.style.display = isBrush ? 'block' : 'none';

      if (bgHintText) {
        const hints = {
          wand: '🪄 마술봉: 클릭한 위치와 이어진 배경만 투명하게 지웁니다. (로고 안쪽 글자 보호)',
          colorkey: '🎯 컬러키: 클릭한 색상과 비슷한 부분을 이미지 전체에서 한꺼번에 지웁니다.',
          erase: '🧹 지우개: 마우스로 드래그해 남은 미세 잡티를 직접 지워주세요.',
          restore: '🖌️ 복원 브러시: 지워진 영역을 마우스로 드래그하면 원본 픽셀이 되살아납니다.'
        };
        bgHintText.textContent = hints[state.tool] || hints.wand;
      }
    }

    function getCanvasCoords(e) {
      const rect = bgStudioCanvas.getBoundingClientRect();
      const scaleX = bgStudioCanvas.width / rect.width;
      const scaleY = bgStudioCanvas.height / rect.height;
      return {
        x: Math.max(0, Math.min(bgStudioCanvas.width - 1, (e.clientX - rect.left) * scaleX)),
        y: Math.max(0, Math.min(bgStudioCanvas.height - 1, (e.clientY - rect.top) * scaleY)),
        scale: (scaleX + scaleY) * 0.5
      };
    }

    function reapplyLastColorAction() {
      if (!state.lastAction || !state.lastActionBase) return;
      const working = utils.cloneImageData(state.lastActionBase);
      const act = state.lastAction;

      if (act.type === 'wand') {
        bgEngine.applyMagicWand(working, act.x, act.y, state.tolerance, state.feather);
      } else if (act.type === 'colorkey') {
        bgEngine.applyGlobalColorKey(working, act.rgb, state.tolerance, state.feather);
      } else if (act.type === 'autocorner') {
        bgEngine.applyAutoCornerRemoval(working, state.tolerance, state.feather);
      }

      state.workImageData = working;
      renderCanvas();
    }

    function performUndo() {
      if (state.undoStack.length === 0) return;
      state.workImageData = state.undoStack.pop();
      state.lastAction = null;
      state.lastActionBase = null;
      renderCanvas();
      if (bgUndoBtn) bgUndoBtn.disabled = state.undoStack.length === 0;
    }

    async function openStudio(job) {
      if (!bgStudioModal || !bgStudioCanvas) return;

      state.job = job;
      state.undoStack = [];
      state.lastAction = null;
      state.lastActionBase = null;
      state.isDrawing = false;
      if (bgUndoBtn) bgUndoBtn.disabled = true;

      if (bgStudioFileName) bgStudioFileName.textContent = `${job.name} — 배경 삭제`;
      bgStudioModal.classList.add('active');
      document.body.style.overflow = 'hidden';
      updateEnvStatusUI();
      updateToolUI();
      setLoading(true, '원본 이미지 불러오는 중...');

      try {
        const origImg = await utils.loadImageFromBlob(job.file);
        const w = origImg.naturalWidth || origImg.width;
        const h = origImg.naturalHeight || origImg.height;

        bgStudioCanvas.width = w;
        bgStudioCanvas.height = h;
        state.ctx = bgStudioCanvas.getContext('2d', { willReadFrequently: true });
        state.ctx.clearRect(0, 0, w, h);
        state.ctx.drawImage(origImg, 0, 0, w, h);
        state.origImageData = state.ctx.getImageData(0, 0, w, h);

        if (job.bgRemovedBlob) {
          const editedImg = await utils.loadImageFromBlob(job.bgRemovedBlob);
          state.ctx.clearRect(0, 0, w, h);
          state.ctx.drawImage(editedImg, 0, 0, w, h);
          state.workImageData = state.ctx.getImageData(0, 0, w, h);
        } else {
          state.workImageData = utils.cloneImageData(state.origImageData);
        }

        if (bgStudioResBadge) bgStudioResBadge.textContent = `${w} × ${h} px`;
        if (bgPickedSwatch) {
          bgPickedSwatch.style.background =
            'repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%) 50% / 8px 8px';
        }
        if (bgPickedHex) bgPickedHex.textContent = '클릭하여 선택';

        renderCanvas();
      } catch (err) {
        console.error('BG Studio load error:', err);
        utils.showToast('❌ 이미지를 스튜디오에 불러오지 못했습니다.');
        closeStudio();
      } finally {
        setLoading(false);
      }
    }

    function closeStudio() {
      if (!bgStudioModal) return;
      bgStudioModal.classList.remove('active');
      document.body.style.overflow = '';
      state.job = null;
      state.origImageData = null;
      state.workImageData = null;
      state.undoStack = [];
      state.lastAction = null;
      state.lastActionBase = null;
      state.isDrawing = false;
    }

    // --------------------------------------------------------
    // Bind Events & Initialize
    // --------------------------------------------------------
    function init({ onApplyJob } = {}) {
      onApplyCallback = typeof onApplyJob === 'function' ? onApplyJob : null;

      envFileInput = document.getElementById('envFileInput');
      headerEnvBtn = document.getElementById('headerEnvBtn');
      headerEnvLabel = document.getElementById('headerEnvLabel');
      envModal = document.getElementById('envModal');
      envModalBackdrop = document.getElementById('envModalBackdrop');
      envModalCloseBtn = document.getElementById('envModalCloseBtn');
      envStatusBadge = document.getElementById('envStatusBadge');
      envCurrentStatusText = document.getElementById('envCurrentStatusText');
      envProviderSelectWrap = document.getElementById('envProviderSelectWrap');
      envProviderSelect = document.getElementById('envProviderSelect');
      btnTriggerEnvUpload = document.getElementById('btnTriggerEnvUpload');
      btnClearEnvKey = document.getElementById('btnClearEnvKey');
      btnDownloadEnvSample = document.getElementById('btnDownloadEnvSample');
      studioEnvStatusPill = document.getElementById('studioEnvStatusPill');
      studioEnvLoadBtn = document.getElementById('studioEnvLoadBtn');
      studioAiRemoveBtn = document.getElementById('studioAiRemoveBtn');

      bgStudioModal = document.getElementById('bgStudioModal');
      bgStudioBackdrop = document.getElementById('bgStudioBackdrop');
      bgStudioCloseBtn = document.getElementById('bgStudioCloseBtn');
      bgStudioFileName = document.getElementById('bgStudioFileName');
      bgStudioResBadge = document.getElementById('bgStudioResBadge');
      bgCanvasViewport = document.getElementById('bgCanvasViewport');
      bgStudioCanvas = document.getElementById('bgStudioCanvas');
      bgCanvasLoading = document.getElementById('bgCanvasLoading');
      bgCanvasLoadingText = document.getElementById('bgCanvasLoadingText');
      bgHintText = document.getElementById('bgHintText');

      bgBgChips = document.querySelectorAll('.bg-bg-chip');
      bgToolBtns = document.querySelectorAll('.bg-tool-btn');
      bgCompareBtn = document.getElementById('bgCompareBtn');
      bgUndoBtn = document.getElementById('bgUndoBtn');
      bgResetBtn = document.getElementById('bgResetBtn');
      bgAutoCornerBtn = document.getElementById('bgAutoCornerBtn');

      bgPickedSwatch = document.getElementById('bgPickedSwatch');
      bgPickedHex = document.getElementById('bgPickedHex');
      bgColorKeySliders = document.getElementById('bgColorKeySliders');
      bgBrushSliderWrap = document.getElementById('bgBrushSliderWrap');
      bgToleranceRange = document.getElementById('bgToleranceRange');
      bgToleranceVal = document.getElementById('bgToleranceVal');
      bgFeatherRange = document.getElementById('bgFeatherRange');
      bgFeatherVal = document.getElementById('bgFeatherVal');
      bgBrushSizeRange = document.getElementById('bgBrushSizeRange');
      bgBrushSizeVal = document.getElementById('bgBrushSizeVal');

      bgAutoTransparentCheck = document.getElementById('bgAutoTransparentCheck');
      bgDownloadPngBtn = document.getElementById('bgDownloadPngBtn');
      bgApplyToJobBtn = document.getElementById('bgApplyToJobBtn');

      // .env modal listeners
      headerEnvBtn?.addEventListener('click', openEnvModal);
      envModalCloseBtn?.addEventListener('click', closeEnvModal);
      envModalBackdrop?.addEventListener('click', closeEnvModal);
      studioEnvLoadBtn?.addEventListener('click', openEnvModal);

      btnTriggerEnvUpload?.addEventListener('click', () => {
        if (!envFileInput) return;
        envFileInput.value = '';
        envFileInput.click();
      });

      envFileInput?.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const provider = envMgr.loadFromText(text, file.name);
          updateEnvStatusUI();
          if (provider && provider.supported) {
            utils.showToast(`🔑 .env 적용 완료! (${provider.name} AI 배경 제거 활성화)`);
          } else if (provider) {
            utils.showToast('⚠️ .env 파일을 읽었지만 지원되는 AI API 키를 찾지 못했습니다.');
          } else {
            utils.showToast('⚠️ .env 파일에서 유효한 KEY=VALUE 항목을 찾지 못했습니다.');
          }
        } catch (_) {
          utils.showToast('❌ .env 파일을 읽는 중 오류가 발생했습니다.');
        }
      });

      envProviderSelect?.addEventListener('change', () => {
        envMgr.setSelectedProvider(envProviderSelect.value);
        updateEnvStatusUI();
        const active = envMgr.getActiveProvider();
        if (active) utils.showToast(`🔄 AI 배경 제거 엔진을 ${active.name}(으)로 전환했습니다.`);
      });

      btnClearEnvKey?.addEventListener('click', () => {
        envMgr.clear();
        updateEnvStatusUI();
        utils.showToast('🗑️ 메모리에서 .env API 키를 안전하게 해제했습니다.');
      });

      btnDownloadEnvSample?.addEventListener('click', () => {
        const sampleText = [
          '# Smart Image Resizer - 개인 AI 배경 제거용 .env 예시 파일',
          '# 아래 중 보유하신 API 키 1개 이상을 입력한 뒤 파일명을 .env 로 저장해 불러오세요.',
          '# (Google AIza... 키 등은 변수명이 달라도 자동으로 인식합니다)',
          '# 불러온 키는 현재 브라우저 메모리에만 보관되며 외부로 저장되지 않습니다.',
          '',
          'GEMINI_API_KEY=',
          '# GOOGLE_API_KEY=',
          '# REMOVE_BG_API_KEY=',
          '# PHOTOROOM_API_KEY=',
          '# CLIPDROP_API_KEY=',
          '# OPENAI_API_KEY=',
          ''
        ].join('\n');
        const blob = new Blob([sampleText], { type: 'text/plain;charset=utf-8' });
        utils.triggerDownload(blob, '.env.example');
      });

      // BG Studio listeners
      bgStudioCloseBtn?.addEventListener('click', closeStudio);
      bgStudioBackdrop?.addEventListener('click', closeStudio);

      bgBgChips.forEach(chip => {
        chip.addEventListener('click', () => {
          bgBgChips.forEach(c => c.classList.remove('active'));
          chip.classList.add('active');
          if (bgCanvasViewport) {
            bgCanvasViewport.className = `bg-canvas-viewport bg-mode-${chip.dataset.bg}`;
          }
        });
      });

      bgToolBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          state.tool = btn.dataset.tool;
          updateToolUI();
        });
      });

      bgToleranceRange?.addEventListener('input', () => {
        state.tolerance = parseInt(bgToleranceRange.value, 10);
        if (bgToleranceVal) bgToleranceVal.textContent = state.tolerance;
        reapplyLastColorAction();
      });

      bgFeatherRange?.addEventListener('input', () => {
        state.feather = parseInt(bgFeatherRange.value, 10);
        if (bgFeatherVal) bgFeatherVal.textContent = state.feather;
        reapplyLastColorAction();
      });

      bgBrushSizeRange?.addEventListener('input', () => {
        state.brushSize = parseInt(bgBrushSizeRange.value, 10);
        if (bgBrushSizeVal) bgBrushSizeVal.textContent = `${state.brushSize} px`;
      });

      // Canvas interactions
      bgStudioCanvas?.addEventListener('pointerdown', (e) => {
        if (!state.workImageData) return;
        const pt = getCanvasCoords(e);

        if (state.tool === 'wand' || state.tool === 'colorkey') {
          const ix = Math.floor(pt.x);
          const iy = Math.floor(pt.y);
          const idx = (iy * state.workImageData.width + ix) * 4;
          const rgb = [
            state.workImageData.data[idx],
            state.workImageData.data[idx + 1],
            state.workImageData.data[idx + 2]
          ];
          if (state.workImageData.data[idx + 3] === 0) {
            utils.showToast('ℹ️ 이미 투명하게 지워진 영역입니다.');
            return;
          }

          pushUndoState(state.workImageData);
          state.lastActionBase = utils.cloneImageData(state.workImageData);
          state.lastAction = { type: state.tool, x: ix, y: iy, rgb };
          updatePickedColorDisplay(rgb);

          if (state.tool === 'wand') {
            bgEngine.applyMagicWand(state.workImageData, ix, iy, state.tolerance, state.feather);
          } else {
            bgEngine.applyGlobalColorKey(state.workImageData, rgb, state.tolerance, state.feather);
          }
          renderCanvas();
        } else {
          bgStudioCanvas.setPointerCapture(e.pointerId);
          pushUndoState(state.workImageData);
          state.lastAction = null;
          state.lastActionBase = null;
          state.isDrawing = true;
          state.lastBrushPt = pt;
          const radius = Math.max(2, state.brushSize * 0.5 * pt.scale);
          bgEngine.applyBrushStroke(
            state.workImageData,
            state.origImageData,
            pt.x, pt.y, pt.x, pt.y,
            radius,
            state.tool
          );
          renderCanvas();
        }
      });

      bgStudioCanvas?.addEventListener('pointermove', (e) => {
        if (!state.isDrawing || !state.workImageData) return;
        const pt = getCanvasCoords(e);
        const prev = state.lastBrushPt || pt;
        const radius = Math.max(2, state.brushSize * 0.5 * pt.scale);
        bgEngine.applyBrushStroke(
          state.workImageData,
          state.origImageData,
          prev.x, prev.y, pt.x, pt.y,
          radius,
          state.tool
        );
        state.lastBrushPt = pt;
        renderCanvas();
      });

      const stopBrush = () => {
        state.isDrawing = false;
        state.lastBrushPt = null;
      };
      bgStudioCanvas?.addEventListener('pointerup', stopBrush);
      bgStudioCanvas?.addEventListener('pointercancel', stopBrush);

      bgAutoCornerBtn?.addEventListener('click', () => {
        if (!state.workImageData) return;
        pushUndoState(state.workImageData);
        state.lastActionBase = utils.cloneImageData(state.workImageData);
        state.lastAction = { type: 'autocorner' };

        const res = bgEngine.applyAutoCornerRemoval(state.workImageData, state.tolerance, state.feather);
        updatePickedColorDisplay(res.targetRgb);
        renderCanvas();
        utils.showToast('⚡ 모서리 배경을 자동으로 지웠습니다! 슬라이더로 미세 조절할 수 있어요.');
      });

      if (bgCompareBtn) {
        const showOrig = () => { if (state.origImageData) renderCanvas(state.origImageData); };
        const showWork = () => { if (state.workImageData) renderCanvas(state.workImageData); };
        bgCompareBtn.addEventListener('pointerdown', showOrig);
        bgCompareBtn.addEventListener('pointerup', showWork);
        bgCompareBtn.addEventListener('pointerleave', showWork);
      }

      bgUndoBtn?.addEventListener('click', performUndo);

      bgResetBtn?.addEventListener('click', () => {
        if (!state.origImageData) return;
        pushUndoState(state.workImageData);
        state.workImageData = utils.cloneImageData(state.origImageData);
        state.lastAction = null;
        state.lastActionBase = null;
        renderCanvas();
        utils.showToast('🔄 원본 이미지 상태로 초기화되었습니다.');
      });

      studioAiRemoveBtn?.addEventListener('click', async () => {
        if (!state.job) return;
        const provider = envMgr.getActiveProvider();
        if (!provider || !provider.supported) {
          openEnvModal();
          return;
        }

        setLoading(true, `${provider.name} AI로 배경을 정밀 제거 중...`);
        try {
          const result = await envMgr.removeBackgroundWithAI(state.job.file, (msg) => setLoading(true, msg));
          const aiImg = await utils.loadImageFromBlob(result.blob);

          pushUndoState(state.workImageData);
          state.lastAction = null;
          state.lastActionBase = null;

          state.ctx.clearRect(0, 0, bgStudioCanvas.width, bgStudioCanvas.height);
          state.ctx.drawImage(aiImg, 0, 0, bgStudioCanvas.width, bgStudioCanvas.height);
          state.workImageData = state.ctx.getImageData(0, 0, bgStudioCanvas.width, bgStudioCanvas.height);

          utils.showToast(`✨ ${result.providerName} AI 배경 제거 완료! 지우개/복원 브러시로 추가 보정도 가능합니다.`);
        } catch (err) {
          console.error('AI BG removal error:', err);
          utils.showToast(`❌ ${err.message || 'AI 배경 제거에 실패했습니다.'}`, 4500);
        } finally {
          setLoading(false);
        }
      });

      bgDownloadPngBtn?.addEventListener('click', async () => {
        if (!state.job || !bgStudioCanvas) return;
        renderCanvas();
        const blob = await new Promise(res => bgStudioCanvas.toBlob(res, 'image/png'));
        if (blob) {
          const baseName = state.job.name.substring(0, state.job.name.lastIndexOf('.')) || state.job.name;
          utils.triggerDownload(blob, `nobg_${baseName}.png`);
        }
      });

      bgApplyToJobBtn?.addEventListener('click', async () => {
        const targetJob = state.job;
        if (!targetJob || !bgStudioCanvas) return;

        renderCanvas();
        const pngBlob = await new Promise(res => bgStudioCanvas.toBlob(res, 'image/png'));
        if (!pngBlob) {
          utils.showToast('❌ 편집 결과를 저장하지 못했습니다.');
          return;
        }

        targetJob.bgRemovedBlob = pngBlob;
        targetJob.hasBgRemoved = true;
        if (bgAutoTransparentCheck?.checked && targetJob.settings.fitMode === 'padding') {
          targetJob.settings.paddingColor = 'transparent';
        }

        closeStudio();
        if (onApplyCallback) await onApplyCallback(targetJob);
        utils.showToast(`🪄 "${targetJob.name}" 배경 삭제가 리사이저에 적용되었습니다!`);
      });

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (envModal?.classList.contains('active')) {
            closeEnvModal();
            return;
          }
          if (bgStudioModal?.classList.contains('active')) {
            closeStudio();
            return;
          }
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          if (bgStudioModal?.classList.contains('active')) {
            e.preventDefault();
            performUndo();
          }
        }
      });

      updateEnvStatusUI();
    }

    return {
      init,
      openStudio,
      closeStudio,
      openEnvModal,
      closeEnvModal
    };
  }

  global.BgStudioController = createController();
})(typeof window !== 'undefined' ? window : global);
