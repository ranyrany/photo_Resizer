/**
 * Smart Image Resizer - Main Application Controller
 * Manages resize controls, file uploads (drop/browse/paste), job queue,
 * preview modal, and batch ZIP export.
 */

document.addEventListener('DOMContentLoaded', () => {
  const utils = window.ResizerUtils;
  const engine = window.ResizeEngine;
  const bgStudio = window.BgStudioController;

  // ========================================================
  // DOM References
  // ========================================================
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('fileInput');
  const browseBtn = document.getElementById('browseBtn');
  const queueSection = document.getElementById('queueSection');
  const fileList = document.getElementById('fileList');
  const queueCount = document.getElementById('queueCount');
  const batchDownloadBtn = document.getElementById('batchDownloadBtn');
  const currentSettingsBadge = document.getElementById('currentSettingsBadge');

  // Mode Switcher
  const tabRatioMode = document.getElementById('tabRatioMode');
  const tabDimensionMode = document.getElementById('tabDimensionMode');
  const ratioBlock = document.getElementById('ratioBlock');
  const dimensionBlock = document.getElementById('dimensionBlock');

  // Ratio Controls
  const ratioBtns = document.querySelectorAll('.ratio-btn');
  const customRatioWrap = document.getElementById('customRatioWrap');
  const customWidthInput = document.getElementById('customWidth');
  const customHeightInput = document.getElementById('customHeight');
  const customRatioBadge = document.getElementById('customRatioBadge');

  // Dimension Controls
  const dimWidthInput = document.getElementById('dimWidthInput');
  const dimHeightInput = document.getElementById('dimHeightInput');
  const dimUnitSelect = document.getElementById('dimUnitSelect');
  const dimDpiSelect = document.getElementById('dimDpiSelect');
  const dimDpiGroup = document.getElementById('dimDpiGroup');
  const calcPixelBadge = document.getElementById('calcPixelBadge');
  const dimChips = document.querySelectorAll('.dim-chip');

  const dimAspectLockBtn = document.getElementById('dimAspectLockBtn');
  const dimAspectLockIcon = document.getElementById('dimAspectLockIcon');
  const dimAspectLockText = document.getElementById('dimAspectLockText');
  const dimOrigInfoBar = document.getElementById('dimOrigInfoBar');
  const dimOrigSizeLabel = document.getElementById('dimOrigSizeLabel');
  const btnUseOrigDim = document.getElementById('btnUseOrigDim');
  const dimScaleChips = document.querySelectorAll('.dim-scale-chip');

  // Fit Mode & Padding Color Controls
  const fitModeBtns = document.querySelectorAll('.fit-mode-btn');
  const paddingColorPanel = document.getElementById('paddingColorPanel');
  const colorChips = document.querySelectorAll('.color-chip');
  const customColorInput = document.getElementById('customColorInput');
  const customColorText = document.getElementById('customColorText');

  // Compression Controls
  const compressRadios = document.querySelectorAll('input[name="compressStrategy"]');
  const smartQualityPanel = document.getElementById('smartQualityPanel');
  const targetSizePanel = document.getElementById('targetSizePanel');
  const qualityRange = document.getElementById('qualityRange');
  const qualityValBadge = document.getElementById('qualityValBadge');
  const targetChips = document.querySelectorAll('.target-chip');
  const customTargetKbInput = document.getElementById('customTargetKbInput');
  const targetStatusBadge = document.getElementById('targetStatusBadge');
  const compressGuidelineText = document.getElementById('compressGuidelineText');

  // Preview Modal
  const previewModal = document.getElementById('previewModal');
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const modalFileName = document.getElementById('modalFileName');
  const modalBadge = document.getElementById('modalBadge');
  const modalPreviewImg = document.getElementById('modalPreviewImg');
  const modalDownloadBtn = document.getElementById('modalDownloadBtn');
  const modalOpenBgStudioBtn = document.getElementById('modalOpenBgStudioBtn');

  // ========================================================
  // Application State
  // ========================================================
  let currentResizeType = 'ratio';
  let currentRatio = { type: '1:1', w: 1, h: 1 };
  let currentDimension = {
    w: 35,
    h: 45,
    unit: 'mm',
    dpi: 300,
    presetName: '여권 (35×45mm)'
  };

  let isDimAspectLocked = true;
  let currentDimRatio = 35 / 45;
  let lastUploadedDimensions = null;

  let currentFitMode = 'padding';
  let currentPaddingColor = '#ffffff';
  let currentCompress = {
    strategy: 'smartQuality',
    quality: 0.85,
    targetKb: 300
  };

  let activeModalJob = null;
  const fileJobs = new Map();

  // ========================================================
  // 1. Mode Switcher & Aspect Ratio Controls
  // ========================================================
  tabRatioMode.addEventListener('click', () => {
    tabRatioMode.classList.add('active');
    tabDimensionMode.classList.remove('active');
    ratioBlock.style.display = 'flex';
    dimensionBlock.style.display = 'none';
    currentResizeType = 'ratio';
    updateSettingsBadge();
  });

  tabDimensionMode.addEventListener('click', () => {
    tabDimensionMode.classList.add('active');
    tabRatioMode.classList.remove('active');
    dimensionBlock.style.display = 'flex';
    ratioBlock.style.display = 'none';
    currentResizeType = 'dimension';
    updateDimensionCalculations();
  });

  ratioBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      ratioBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const radio = btn.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;

      const ratioType = btn.dataset.ratio;
      if (ratioType === 'custom') {
        customRatioWrap.style.display = 'flex';
        updateCustomRatioFromInputs();
      } else {
        customRatioWrap.style.display = 'none';
        currentRatio = {
          type: ratioType,
          w: parseFloat(btn.dataset.w) || 1,
          h: parseFloat(btn.dataset.h) || 1
        };
      }
      updateSettingsBadge();
    });
  });

  [customWidthInput, customHeightInput].forEach(inp => {
    inp.addEventListener('input', () => {
      updateCustomRatioFromInputs();
      updateSettingsBadge();
    });
  });

  function updateCustomRatioFromInputs() {
    const w = Math.max(1, parseFloat(customWidthInput.value) || 1);
    const h = Math.max(1, parseFloat(customHeightInput.value) || 1);
    currentRatio = { type: 'custom', w, h };
    customRatioBadge.textContent = `${w}:${h} 커스텀 비율`;
  }

  // ========================================================
  // 2. Exact Dimension Controls (mm / cm / inch / px + DPI)
  // ========================================================
  function updateDimensionCalculations() {
    const w = parseFloat(dimWidthInput.value) || 1;
    const h = parseFloat(dimHeightInput.value) || 1;
    const unit = dimUnitSelect.value;
    const dpi = parseInt(dimDpiSelect.value, 10) || 300;

    currentDimension.w = w;
    currentDimension.h = h;
    currentDimension.unit = unit;
    currentDimension.dpi = dpi;

    const pxDim = engine.convertUnitsToPixels(w, h, unit, dpi);
    calcPixelBadge.textContent = `${pxDim.w} × ${pxDim.h} px`;
    updateSettingsBadge();
  }

  function syncDimLockUI() {
    if (!dimAspectLockBtn) return;
    dimAspectLockBtn.classList.toggle('active', isDimAspectLocked);
    if (dimAspectLockIcon) {
      dimAspectLockIcon.className = isDimAspectLocked ? 'fa-solid fa-link' : 'fa-solid fa-link-slash';
    }
    if (dimAspectLockText) {
      dimAspectLockText.textContent = isDimAspectLocked ? '비율 고정' : '비율 자유';
    }
    dimAspectLockBtn.title = isDimAspectLocked
      ? '가로/세로 비율 고정 (켜짐: 하나만 수정해도 다른 쪽이 자동 계산됩니다)'
      : '가로/세로 비율 고정 해제됨 (가로와 세로를 독립적으로 자유 변경)';
  }

  dimWidthInput.addEventListener('input', () => {
    currentDimension.presetName = '';
    dimChips.forEach(c => c.classList.remove('active'));
    const newW = parseFloat(dimWidthInput.value);
    if (!isNaN(newW) && newW > 0) {
      if (isDimAspectLocked && currentDimRatio > 0) {
        dimHeightInput.value = engine.formatDimValue(newW / currentDimRatio, dimUnitSelect.value);
      } else {
        const curH = parseFloat(dimHeightInput.value);
        if (curH > 0) currentDimRatio = newW / curH;
      }
    }
    updateDimensionCalculations();
  });

  dimHeightInput.addEventListener('input', () => {
    currentDimension.presetName = '';
    dimChips.forEach(c => c.classList.remove('active'));
    const newH = parseFloat(dimHeightInput.value);
    if (!isNaN(newH) && newH > 0) {
      if (isDimAspectLocked && currentDimRatio > 0) {
        dimWidthInput.value = engine.formatDimValue(newH * currentDimRatio, dimUnitSelect.value);
      } else {
        const curW = parseFloat(dimWidthInput.value);
        if (curW > 0) currentDimRatio = curW / newH;
      }
    }
    updateDimensionCalculations();
  });

  dimAspectLockBtn?.addEventListener('click', () => {
    isDimAspectLocked = !isDimAspectLocked;
    if (isDimAspectLocked) {
      const w = parseFloat(dimWidthInput.value) || 1;
      const h = parseFloat(dimHeightInput.value) || 1;
      currentDimRatio = w / h;
    }
    syncDimLockUI();
  });

  dimScaleChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const scale = parseFloat(chip.dataset.scale);
      if (isNaN(scale) || scale <= 0) return;
      const curW = parseFloat(dimWidthInput.value) || 1;
      const curH = parseFloat(dimHeightInput.value) || 1;
      dimWidthInput.value = engine.formatDimValue(curW * scale, dimUnitSelect.value);
      dimHeightInput.value = engine.formatDimValue(curH * scale, dimUnitSelect.value);
      currentDimension.presetName = `${Math.round(scale * 100)}% 조절`;
      dimChips.forEach(c => c.classList.remove('active'));
      updateDimensionCalculations();
    });
  });

  btnUseOrigDim?.addEventListener('click', () => {
    if (!lastUploadedDimensions) return;
    dimWidthInput.value = lastUploadedDimensions.w;
    dimHeightInput.value = lastUploadedDimensions.h;
    dimUnitSelect.value = 'px';
    dimDpiGroup.style.display = 'none';

    currentDimRatio = lastUploadedDimensions.w / lastUploadedDimensions.h;
    isDimAspectLocked = true;
    syncDimLockUI();

    currentDimension.presetName = `원본 (${lastUploadedDimensions.w}×${lastUploadedDimensions.h}px)`;
    dimChips.forEach(c => c.classList.remove('active'));
    updateDimensionCalculations();
    utils.showToast(`📷 업로드된 사진 원본 크기(${lastUploadedDimensions.w}×${lastUploadedDimensions.h}px)가 적용되었습니다.`);
  });

  dimUnitSelect.addEventListener('change', () => {
    dimDpiGroup.style.display = dimUnitSelect.value === 'px' ? 'none' : 'flex';
    updateDimensionCalculations();
  });

  dimDpiSelect.addEventListener('change', updateDimensionCalculations);

  dimChips.forEach(chip => {
    chip.addEventListener('click', () => {
      dimChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');

      const w = parseFloat(chip.dataset.w);
      const h = parseFloat(chip.dataset.h);
      const unit = chip.dataset.unit;
      const dpi = parseInt(chip.dataset.dpi, 10);

      dimWidthInput.value = w;
      dimHeightInput.value = h;
      dimUnitSelect.value = unit;
      dimDpiSelect.value = dpi;
      currentDimRatio = w / h;
      dimDpiGroup.style.display = unit === 'px' ? 'none' : 'flex';
      currentDimension.presetName = chip.textContent.trim();
      updateDimensionCalculations();
    });
  });

  // ========================================================
  // 3. Fit Mode, Padding Color & Compression Controls
  // ========================================================
  fitModeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      fitModeBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const radio = btn.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;

      currentFitMode = btn.dataset.mode;
      paddingColorPanel.classList.toggle('disabled', currentFitMode === 'crop');
      updateSettingsBadge();
    });
  });

  colorChips.forEach(chip => {
    chip.addEventListener('click', () => {
      colorChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');

      const col = chip.dataset.color;
      currentPaddingColor = col;
      if (col !== 'transparent') {
        customColorInput.value = col;
        customColorText.value = col.toUpperCase();
      } else {
        customColorText.value = '투명 (PNG)';
      }
      updateSettingsBadge();
    });
  });

  customColorInput.addEventListener('input', (e) => {
    currentPaddingColor = e.target.value;
    customColorText.value = currentPaddingColor.toUpperCase();
    colorChips.forEach(c => c.classList.remove('active'));
    updateSettingsBadge();
  });

  customColorText.addEventListener('change', (e) => {
    let val = e.target.value.trim();
    if (!val.startsWith('#')) val = '#' + val;
    if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
      currentPaddingColor = val;
      customColorInput.value = val;
      customColorText.value = val.toUpperCase();
      colorChips.forEach(c => c.classList.remove('active'));
      updateSettingsBadge();
    }
  });

  compressRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      document.querySelectorAll('.compress-radio').forEach(lbl => lbl.classList.remove('active'));
      e.target.closest('.compress-radio').classList.add('active');

      const strategy = e.target.value;
      currentCompress.strategy = strategy;
      const isTarget = strategy === 'targetSize';
      smartQualityPanel.style.display = isTarget ? 'none' : 'flex';
      targetSizePanel.style.display = isTarget ? 'flex' : 'none';
      compressGuidelineText.innerHTML = isTarget
        ? `목표 용량 한도: 사진 크기를 <strong>최대 ${currentCompress.targetKb} KB 이하</strong>로 엄격하게 자동 맞춤합니다.`
        : `스마트 화질: <strong>품질 ${Math.round(currentCompress.quality * 100)}%</strong>로 고해상도를 유지하며 약 60% ~ 80% 압축합니다.`;
      updateSettingsBadge();
    });
  });

  qualityRange.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    currentCompress.quality = val / 100;
    const label = val >= 90 ? '초고화질' : val >= 75 ? '고화질 권장' : val >= 50 ? '경량 최적화' : '초경량 압축';
    qualityValBadge.textContent = `${val}% (${label})`;
    compressGuidelineText.innerHTML = `품질 <strong>${val}%</strong> 적용: 선명도와 파일 크기(수십 KB ~ 수백 KB)를 최적 균형으로 압축합니다.`;
    updateSettingsBadge();
  });

  targetChips.forEach(chip => {
    chip.addEventListener('click', () => {
      targetChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      const kb = parseInt(chip.dataset.kb, 10);
      currentCompress.targetKb = kb;
      customTargetKbInput.value = kb;
      const label = kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`;
      targetStatusBadge.textContent = `최대 ${label}로 자동 최적화`;
      compressGuidelineText.innerHTML = `목표 용량 한도: 사진 크기를 <strong>최대 ${label} 이하</strong>로 엄격하게 자동 맞춤합니다.`;
      updateSettingsBadge();
    });
  });

  customTargetKbInput.addEventListener('input', () => {
    const kb = Math.max(10, parseInt(customTargetKbInput.value, 10) || 100);
    currentCompress.targetKb = kb;
    targetChips.forEach(c => c.classList.remove('active'));
    const label = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
    targetStatusBadge.textContent = `최대 ${label}로 자동 최적화`;
    compressGuidelineText.innerHTML = `목표 용량 한도: 사진 크기를 <strong>최대 ${kb} KB 이하</strong>로 엄격하게 자동 맞춤합니다.`;
    updateSettingsBadge();
  });

  function updateSettingsBadge() {
    let sizeDesc = '';
    if (currentResizeType === 'ratio') {
      sizeDesc = engine.formatSpecLabel({ resizeType: 'ratio', ratio: currentRatio }, true);
    } else {
      const pxDim = engine.convertUnitsToPixels(
        currentDimension.w,
        currentDimension.h,
        currentDimension.unit,
        currentDimension.dpi
      );
      const label = currentDimension.presetName ? `${currentDimension.presetName} ` : '';
      sizeDesc = `${label}${currentDimension.w}${currentDimension.unit} (${pxDim.w}×${pxDim.h}px)`;
    }

    const modeStr = currentFitMode === 'padding'
      ? `Padding (${currentPaddingColor === 'transparent' ? '투명' : currentPaddingColor.toUpperCase()})`
      : 'Crop (자르기)';

    const compStr = currentCompress.strategy === 'targetSize'
      ? `🎯 최대 ${currentCompress.targetKb}KB 이하`
      : `⚡ 품질 ${Math.round(currentCompress.quality * 100)}%`;

    currentSettingsBadge.textContent = `${sizeDesc} • ${modeStr} • ${compStr}`;
  }

  // ========================================================
  // 4. File Upload, Drag & Drop, and Clipboard Paste
  // ========================================================
  browseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  dropzone.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleNewFiles(Array.from(e.target.files));
      fileInput.value = '';
    }
  });

  ['dragenter', 'dragover'].forEach(evtName => {
    window.addEventListener(evtName, (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-active');
    }, false);
  });

  ['dragleave', 'dragend'].forEach(evtName => {
    window.addEventListener(evtName, (e) => {
      e.preventDefault();
      if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
        dropzone.classList.remove('drag-active');
      }
    }, false);
  });

  dropzone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag-active');
  });

  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('drag-active');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleNewFiles(Array.from(e.dataTransfer.files));
    }
  });

  window.addEventListener('paste', (e) => {
    if (!e.clipboardData || !e.clipboardData.items) return;
    const files = [];
    for (let i = 0; i < e.clipboardData.items.length; i++) {
      const item = e.clipboardData.items[i];
      if (item.type.indexOf('image') !== -1) {
        const file = item.getAsFile();
        if (file) {
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const ext = file.type.split('/')[1] || 'png';
          files.push(new File([file], `clipboard_${timestamp}.${ext}`, { type: file.type }));
        }
      }
    }
    if (files.length > 0) {
      handleNewFiles(files);
      utils.showToast(`📋 클립보드에서 ${files.length}개의 사진을 성공적으로 붙여넣었습니다!`);
    }
  });

  // ========================================================
  // 5. File Queue & Card Rendering
  // ========================================================
  function handleNewFiles(files) {
    const validImageFiles = files.filter(
      f => f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|bmp|gif)$/i.test(f.name)
    );

    if (validImageFiles.length === 0) {
      utils.showToast('⚠️ 지원되는 이미지 파일(.jpg, .png, .webp, .bmp 등)을 선택해 주세요.');
      return;
    }

    queueSection.style.display = 'flex';

    // Detect original dimensions of the first uploaded photo
    utils.loadImageFromBlob(validImageFiles[0]).then(img => {
      lastUploadedDimensions = { w: img.naturalWidth, h: img.naturalHeight };
      if (dimOrigInfoBar && dimOrigSizeLabel) {
        dimOrigSizeLabel.textContent = `${img.naturalWidth} × ${img.naturalHeight} px`;
        dimOrigInfoBar.style.display = 'flex';
      }
    }).catch(() => {});

    validImageFiles.forEach(file => {
      const id = `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const job = {
        id,
        file,
        name: file.name,
        originalSize: file.size,
        settings: {
          resizeType: currentResizeType,
          ratio: { ...currentRatio },
          dimension: { ...currentDimension },
          fitMode: currentFitMode,
          paddingColor: currentPaddingColor,
          compress: { ...currentCompress }
        },
        rotation: 0,
        bgRemovedBlob: null,
        hasBgRemoved: false,
        originalWidth: 0,
        originalHeight: 0,
        targetWidth: 0,
        targetHeight: 0,
        resultBlob: null,
        resultSize: 0,
        thumbnailDataUrl: null,
        status: 'pending',
        progress: 0
      };

      fileJobs.set(id, job);
      renderFileCard(job);
      processImageResize(job);
    });

    updateQueueCount();
  }

  function renderFileCard(job) {
    const card = document.createElement('div');
    card.id = job.id;
    card.className = 'file-card';

    const specLabel = engine.formatSpecLabel(job.settings, true);
    const modeLabel = job.settings.fitMode === 'padding' ? 'Padding' : 'Crop';

    card.innerHTML = `
      <div class="file-card-top">
        <div class="file-info-side">
          <div class="file-thumb-box" id="${job.id}_thumbBox" title="클릭하여 대형 화면으로 미리보기">
            <i class="fa-regular fa-image file-thumb-placeholder"></i>
          </div>

          <div class="file-name-group">
            <span class="file-name-text" title="${utils.escapeHtml(job.name)}">${utils.escapeHtml(job.name)}</span>
            <div class="file-meta-row">
              <span class="meta-orig-res" id="${job.id}_origRes">분석 중...</span>
              <span class="meta-arrow">→</span>
              <span class="meta-target-res" id="${job.id}_targetRes">계산 중...</span>
              <span class="meta-settings-tag" id="${job.id}_settingsTag">${specLabel} • ${modeLabel}</span>
              <span class="meta-size-change" id="${job.id}_sizeChange" style="display: none;"></span>
            </div>
          </div>
        </div>

        <div class="file-action-side">
          <button class="btn-bg-remove-card" id="${job.id}_bgRemoveBtn" title="선택 색상 지우기 / 배경 삭제 스튜디오 열기">
            <i class="fa-solid fa-wand-magic-sparkles"></i>
            <span>배경 지우기</span>
          </button>
          <button class="btn-rotate-card" id="${job.id}_rotLeftBtn" title="반시계방향 90° 회전">
            <i class="fa-solid fa-rotate-left"></i>
          </button>
          <button class="btn-rotate-card" id="${job.id}_rotRightBtn" title="시계방향 90° 회전">
            <i class="fa-solid fa-rotate-right"></i>
          </button>
          <button id="${job.id}_downloadBtn" class="btn-download-file" disabled title="리사이즈된 이미지 다운로드">
            <i class="fa-solid fa-download"></i>
            <span>다운로드</span>
          </button>
          <button id="${job.id}_removeBtn" class="btn-remove-file" title="목록에서 제거">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
      </div>

      <div class="progress-container">
        <div class="progress-track">
          <div class="progress-fill" id="${job.id}_progressFill"></div>
        </div>
        <div class="progress-meta-row">
          <span class="progress-status-text" id="${job.id}_statusText">
            <i class="fa-solid fa-spinner fa-spin"></i> 대기열 등록 완료...
          </span>
          <span class="progress-percent-text" id="${job.id}_percentText">0%</span>
        </div>
      </div>
    `;

    fileList.prepend(card);

    document.getElementById(`${job.id}_thumbBox`).addEventListener('click', () => {
      if (job.status === 'completed' && job.thumbnailDataUrl) openPreviewModal(job);
    });

    document.getElementById(`${job.id}_bgRemoveBtn`).addEventListener('click', () => {
      bgStudio.openStudio(job);
    });

    document.getElementById(`${job.id}_rotLeftBtn`).addEventListener('click', () => {
      job.rotation = (job.rotation - 90 + 360) % 360;
      processImageResize(job);
      utils.showToast(`🔄 "${job.name}" 90° 좌회전 적용 중...`);
    });

    document.getElementById(`${job.id}_rotRightBtn`).addEventListener('click', () => {
      job.rotation = (job.rotation + 90) % 360;
      processImageResize(job);
      utils.showToast(`🔄 "${job.name}" 90° 우회전 적용 중...`);
    });

    document.getElementById(`${job.id}_downloadBtn`).addEventListener('click', () => {
      if (job.resultBlob) utils.triggerDownload(job.resultBlob, engine.getOutputFilename(job));
    });

    document.getElementById(`${job.id}_removeBtn`).addEventListener('click', () => {
      card.remove();
      if (activeModalJob && activeModalJob.id === job.id) closePreviewModal();
      fileJobs.delete(job.id);
      updateQueueCount();
      if (fileJobs.size === 0) queueSection.style.display = 'none';
    });
  }

  // ========================================================
  // 6. Image Resize Execution Pipeline
  // ========================================================
  async function processImageResize(job) {
    const progressFill = document.getElementById(`${job.id}_progressFill`);
    const statusText = document.getElementById(`${job.id}_statusText`);
    const percentText = document.getElementById(`${job.id}_percentText`);
    const downloadBtn = document.getElementById(`${job.id}_downloadBtn`);
    const thumbBox = document.getElementById(`${job.id}_thumbBox`);
    const origResEl = document.getElementById(`${job.id}_origRes`);
    const targetResEl = document.getElementById(`${job.id}_targetRes`);
    const settingsTag = document.getElementById(`${job.id}_settingsTag`);
    const sizeChangeEl = document.getElementById(`${job.id}_sizeChange`);
    const bgRemoveBtn = document.getElementById(`${job.id}_bgRemoveBtn`);
    const cardEl = document.getElementById(job.id);

    if (progressFill) { progressFill.classList.remove('done'); progressFill.style.width = '10%'; }
    if (percentText) { percentText.classList.remove('done'); percentText.textContent = '10%'; }
    if (downloadBtn) { downloadBtn.disabled = true; downloadBtn.classList.remove('active'); }

    function updateProgress(percent, msg) {
      job.progress = percent;
      if (progressFill) progressFill.style.width = `${percent}%`;
      if (percentText) percentText.textContent = `${percent}%`;
      if (statusText) {
        statusText.innerHTML = percent >= 100
          ? '<i class="fa-solid fa-circle-check" style="color: #10b981;"></i> 리사이즈 & 압축 완료!'
          : `<i class="fa-solid fa-gear fa-spin" style="color: #6366f1;"></i> ${msg}`;
      }
    }

    try {
      updateProgress(15, '원본 이미지 파일 디코딩 중...');
      const img = await utils.loadImageFromBlob(job.bgRemovedBlob || job.file);
      job.originalWidth = img.naturalWidth || img.width;
      job.originalHeight = img.naturalHeight || img.height;

      const isSwapped = job.rotation === 90 || job.rotation === 270;
      const effectiveW = isSwapped ? job.originalHeight : job.originalWidth;
      const effectiveH = isSwapped ? job.originalWidth : job.originalHeight;

      if (origResEl) {
        const rotText = job.rotation > 0 ? ` (${job.rotation}°)` : '';
        origResEl.textContent = `${effectiveW}×${effectiveH}${rotText}`;
      }

      await utils.sleep(60);
      updateProgress(35, '목표 치수 및 캔버스 비율 계산 중...');

      const targetDim = engine.computeTargetDimensions(effectiveW, effectiveH, job.settings);
      job.targetWidth = targetDim.w;
      job.targetHeight = targetDim.h;

      if (targetResEl) targetResEl.textContent = `${job.targetWidth}×${job.targetHeight} px`;

      if (settingsTag) {
        const modeLabel = job.settings.fitMode === 'padding' ? 'Padding' : 'Crop';
        const specStr = engine.formatSpecLabel(job.settings, false);
        const rotLabel = job.rotation > 0 ? ` • ${job.rotation}°` : '';
        const bgLabel = job.hasBgRemoved ? ' • 배경 삭제됨' : '';
        settingsTag.textContent = `${specStr} • ${modeLabel}${rotLabel}${bgLabel}`;
      }

      if (bgRemoveBtn) {
        bgRemoveBtn.classList.toggle('applied', !!job.hasBgRemoved);
        const spanEl = bgRemoveBtn.querySelector('span');
        if (spanEl) spanEl.textContent = job.hasBgRemoved ? '배경 편집됨' : '배경 지우기';
      }

      await utils.sleep(80);
      updateProgress(
        55,
        job.settings.fitMode === 'padding' ? '여백(Padding) 배경 채우기 및 정렬 중...' : '스마트 크롭(Crop) 렌더링 중...'
      );

      const canvas = engine.renderResizedCanvas(img, job, effectiveW, effectiveH);

      await utils.sleep(60);
      updateProgress(75, '고효율 용량 압축 & 최적화 인코딩 중...');

      const outMime = engine.determineOutputMime(job.name, job.settings, job.hasBgRemoved);
      const compressResult = await engine.performAdaptiveCompression(canvas, outMime, job.settings.compress);

      job.resultBlob = compressResult.blob;
      job.resultSize = compressResult.blob.size;
      job.status = 'completed';

      job.thumbnailDataUrl = outMime === 'image/png'
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', 0.85);

      if (thumbBox) {
        thumbBox.innerHTML = `<img src="${job.thumbnailDataUrl}" class="file-thumb-img" alt="Thumbnail">`;
      }
      if (activeModalJob && activeModalJob.id === job.id) {
        modalPreviewImg.src = job.thumbnailDataUrl;
      }

      if (sizeChangeEl) {
        sizeChangeEl.style.display = 'inline-flex';
        const origStr = utils.formatBytes(job.originalSize);
        const resStr = utils.formatBytes(job.resultSize);
        const savedPercent = Math.round((Math.max(0, job.originalSize - job.resultSize) / job.originalSize) * 100);

        if (job.settings.compress.strategy === 'targetSize') {
          const okIcon = job.resultSize <= job.settings.compress.targetKb * 1024 ? '✔' : '';
          sizeChangeEl.innerHTML = `${origStr} → <strong>${resStr}</strong> (${okIcon} 목표 달성)`;
          sizeChangeEl.style.background = '#fee2e2';
          sizeChangeEl.style.color = '#b91c1c';
        } else {
          sizeChangeEl.innerHTML = `${origStr} → <strong>${resStr}</strong> (-${savedPercent}%)`;
          sizeChangeEl.style.background = '#d1fae5';
          sizeChangeEl.style.color = '#059669';
        }
      }

      await utils.sleep(60);
      updateProgress(100, '리사이즈 & 압축 완료!');

      progressFill?.classList.add('done');
      percentText?.classList.add('done');
      cardEl?.classList.add('completed');
      if (downloadBtn) {
        downloadBtn.disabled = false;
        downloadBtn.classList.add('active');
      }

      updateBatchDownloadState();
    } catch (err) {
      console.error('Image resize error:', err);
      if (statusText) {
        statusText.innerHTML = `<i class="fa-solid fa-triangle-exclamation" style="color: #ef4444;"></i> 오류: ${err.message || '리사이즈 실패'}`;
      }
    }
  }

  // ========================================================
  // 7. Large Preview Modal & Batch ZIP Download
  // ========================================================
  function openPreviewModal(job) {
    activeModalJob = job;
    modalFileName.textContent = job.name;

    const specStr = `${engine.formatSpecLabel(job.settings, false)} (${job.targetWidth}×${job.targetHeight}px)`;
    const modeLabel = job.settings.fitMode === 'padding' ? 'Padding' : 'Crop';
    modalBadge.textContent = `${specStr} • ${modeLabel} • 최종 용량: ${utils.formatBytes(job.resultSize)}`;
    modalPreviewImg.src = job.thumbnailDataUrl;

    previewModal.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closePreviewModal() {
    previewModal.classList.remove('active');
    document.body.style.overflow = '';
    activeModalJob = null;
  }

  modalCloseBtn.addEventListener('click', closePreviewModal);
  modalBackdrop.addEventListener('click', closePreviewModal);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && previewModal.classList.contains('active')) {
      closePreviewModal();
    }
  });

  modalDownloadBtn.addEventListener('click', () => {
    if (activeModalJob && activeModalJob.resultBlob) {
      utils.triggerDownload(activeModalJob.resultBlob, engine.getOutputFilename(activeModalJob));
    }
  });

  modalOpenBgStudioBtn?.addEventListener('click', () => {
    const targetJob = activeModalJob;
    if (targetJob) {
      closePreviewModal();
      bgStudio.openStudio(targetJob);
    }
  });

  batchDownloadBtn.addEventListener('click', async () => {
    const completedJobs = Array.from(fileJobs.values()).filter(j => j.status === 'completed' && j.resultBlob);
    if (completedJobs.length === 0) {
      utils.showToast('⚠️ 다운로드할 완료된 사진이 없습니다.');
      return;
    }
    if (!window.JSZip) {
      utils.showToast('❌ JSZip 라이브러리를 불러오지 못했습니다.');
      return;
    }

    batchDownloadBtn.disabled = true;
    batchDownloadBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>ZIP 압축 생성 중...</span>';

    try {
      const zip = new window.JSZip();
      completedJobs.forEach(job => zip.file(engine.getOutputFilename(job), job.resultBlob));

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 }
      });

      utils.triggerDownload(zipBlob, 'resized_images.zip');
      utils.showToast(`📦 ${completedJobs.length}개의 리사이즈 사진이 ZIP 파일로 다운로드되었습니다!`);
    } catch (err) {
      console.error('Batch download error:', err);
      utils.showToast('❌ ZIP 압축 파일 생성 중 오류가 발생했습니다.');
    } finally {
      batchDownloadBtn.disabled = false;
      batchDownloadBtn.innerHTML = '<i class="fa-solid fa-file-zipper"></i> <span>전체 ZIP 일괄 다운로드</span>';
      updateBatchDownloadState();
    }
  });

  function updateBatchDownloadState() {
    let completedCount = 0;
    fileJobs.forEach(j => { if (j.status === 'completed') completedCount++; });
    batchDownloadBtn.disabled = completedCount === 0;
  }

  function updateQueueCount() {
    queueCount.textContent = `${fileJobs.size}개 사진`;
    updateBatchDownloadState();
  }

  // ========================================================
  // Initialize App & Sub-Controllers
  // ========================================================
  bgStudio.init({
    onApplyJob: (job) => processImageResize(job)
  });

  updateDimensionCalculations();
  updateSettingsBadge();
});
