/**
 * Image Change - 圖片轉檔工具
 * 所有圖片處理在本地完成，不上傳到任何伺服器
 */

(function () {
  'use strict';

  // ==================== STATE ====================
  let files = [];
  let results = [];
  let nextId = 0;
  let cropperInstance = null;
  let cropFileId = null;
  let deferredInstallPrompt = null;

  const settings = {
    lockRatio: true,
    watermarkColor: '#ffffff',
  };

  // ==================== DOM ELEMENTS ====================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const dom = {
    viewUpload: $('#view-upload'),
    viewWorkspace: $('#view-workspace'),
    viewResults: $('#view-results'),
    dropZoneMain: $('#drop-zone-main'),
    dropZoneMini: $('#drop-zone-mini'),
    fileInputMain: $('#file-input-main'),
    fileInputAdd: $('#file-input-add'),
    fileCount: $('#file-count'),
    imageGrid: $('#image-grid'),
    btnAddMore: $('#btn-add-more'),
    btnClearAll: $('#btn-clear-all'),
    btnProcess: $('#btn-process'),
    btnBack: $('#btn-back'),
    btnDownloadAll: $('#btn-download-all'),
    outputFormat: $('#output-format'),
    toggleQuality: $('#toggle-quality'),
    qualityOptions: $('#quality-options'),
    qualitySlider: $('#quality-slider'),
    qualityValue: $('#quality-value'),
    toggleResize: $('#toggle-resize'),
    resizeOptions: $('#resize-options'),
    resizeWidth: $('#resize-width'),
    resizeHeight: $('#resize-height'),
    btnLockRatio: $('#btn-lock-ratio'),
    toggleWatermark: $('#toggle-watermark'),
    watermarkOptions: $('#watermark-options'),
    watermarkText: $('#watermark-text'),
    watermarkPosition: $('#watermark-position'),
    watermarkSize: $('#watermark-size'),
    watermarkSizeValue: $('#watermark-size-value'),
    watermarkOpacity: $('#watermark-opacity'),
    watermarkOpacityValue: $('#watermark-opacity-value'),
    cropModal: $('#crop-modal'),
    cropImage: $('#crop-image'),
    btnCropClose: $('#btn-crop-close'),
    btnCropCancel: $('#btn-crop-cancel'),
    btnCropConfirm: $('#btn-crop-confirm'),
    progressModal: $('#progress-modal'),
    progressText: $('#progress-text'),
    progressBar: $('#progress-bar'),
    progressFile: $('#progress-file'),
    resultsGrid: $('#results-grid'),
    resultCount: $('#result-count'),
    summaryCount: $('#summary-count'),
    summaryOriginal: $('#summary-original'),
    summaryProcessed: $('#summary-processed'),
    summarySaved: $('#summary-saved'),
    btnTheme: $('#btn-theme'),
    btnInstall: $('#btn-install'),
  };

  // ==================== THEME ====================
  function initTheme() {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    }
  }

  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  }

  // ==================== PWA ====================
  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  function handleInstallPrompt(e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    dom.btnInstall.classList.remove('hidden');
    dom.btnInstall.classList.add('flex');
  }

  async function installPWA() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const result = await deferredInstallPrompt.userChoice;
    if (result.outcome === 'accepted') {
      dom.btnInstall.classList.add('hidden');
    }
    deferredInstallPrompt = null;
  }

  // ==================== FILE HANDLING ====================
  function isHEIC(file) {
    const name = file.name.toLowerCase();
    return name.endsWith('.heic') || name.endsWith('.heif') || file.type === 'image/heic' || file.type === 'image/heif';
  }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function getExtFromMime(mime) {
    const map = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
    return map[mime] || 'png';
  }

  function stripExt(name) {
    return name.replace(/\.[^.]+$/, '');
  }

  async function addFiles(fileList) {
    const imageFiles = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || isHEIC(f)
    );

    if (imageFiles.length === 0) return;

    for (const file of imageFiles) {
      const entry = {
        id: nextId++,
        file,
        name: file.name,
        size: file.size,
        type: file.type,
        thumbnail: null,
        cropped: null,
      };

      // Generate thumbnail
      try {
        if (isHEIC(file)) {
          entry.thumbnail = await generateHEICThumbnail(file);
        } else {
          entry.thumbnail = URL.createObjectURL(file);
        }
      } catch {
        entry.thumbnail = null;
      }

      files.push(entry);
    }

    showWorkspace();
    renderFileGrid();
  }

  async function generateHEICThumbnail(file) {
    await loadHeic2Any();
    const blob = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.5 });
    const resultBlob = Array.isArray(blob) ? blob[0] : blob;
    return URL.createObjectURL(resultBlob);
  }

  function removeFile(id) {
    const idx = files.findIndex((f) => f.id === id);
    if (idx === -1) return;
    if (files[idx].thumbnail) URL.revokeObjectURL(files[idx].thumbnail);
    files.splice(idx, 1);

    if (files.length === 0) {
      showUpload();
    } else {
      renderFileGrid();
    }
  }

  function clearAllFiles() {
    files.forEach((f) => {
      if (f.thumbnail) URL.revokeObjectURL(f.thumbnail);
    });
    files = [];
    showUpload();
  }

  // ==================== VIEW SWITCHING ====================
  function showUpload() {
    dom.viewUpload.classList.remove('hidden');
    dom.viewWorkspace.classList.add('hidden');
    dom.viewResults.classList.add('hidden');
  }

  function showWorkspace() {
    dom.viewUpload.classList.add('hidden');
    dom.viewWorkspace.classList.remove('hidden');
    dom.viewResults.classList.add('hidden');
  }

  function showResults() {
    dom.viewUpload.classList.add('hidden');
    dom.viewWorkspace.classList.add('hidden');
    dom.viewResults.classList.remove('hidden');
    dom.viewResults.classList.add('animate-fade-in');
  }

  // ==================== RENDER ====================
  function renderFileGrid() {
    dom.fileCount.textContent = files.length + ' 張圖片';

    dom.imageGrid.innerHTML = files
      .map(
        (f) => `
      <div class="image-card bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden animate-slide-up" data-id="${f.id}">
        <div class="relative aspect-square bg-gray-100 dark:bg-slate-700 flex items-center justify-center overflow-hidden">
          ${
            f.thumbnail
              ? `<img src="${f.thumbnail}" alt="${f.name}" class="w-full h-full object-cover" loading="lazy">`
              : `<svg class="w-10 h-10 text-slate-300 dark:text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`
          }
          ${f.cropped ? '<span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[10px] font-medium bg-primary text-white rounded">已裁切</span>' : ''}
          <div class="absolute top-1.5 right-1.5 flex gap-1">
            <button onclick="app.openCrop(${f.id})" class="w-7 h-7 rounded-lg bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition-colors cursor-pointer" title="裁切">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.13 1L6 16a2 2 0 0 0 2 2h15"/><path d="M1 6.13L16 6a2 2 0 0 1 2 2v15"/></svg>
            </button>
            <button onclick="app.removeFile(${f.id})" class="w-7 h-7 rounded-lg bg-black/40 hover:bg-red-500/80 text-white flex items-center justify-center transition-colors cursor-pointer" title="移除">
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>
        <div class="px-3 py-2">
          <p class="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">${f.name}</p>
          <p class="text-[11px] text-slate-400 dark:text-slate-500">${formatSize(f.size)}</p>
        </div>
      </div>
    `
      )
      .join('');
  }

  function renderResults() {
    const format = dom.outputFormat.value;
    const ext = getExtFromMime(format);

    dom.resultCount.textContent = `處理完成 - ${results.length} 張圖片`;
    dom.summaryCount.textContent = results.length;

    const totalOriginal = results.reduce((sum, r) => sum + r.originalSize, 0);
    const totalProcessed = results.reduce((sum, r) => sum + r.blob.size, 0);
    const savedPercent = totalOriginal > 0 ? Math.round((1 - totalProcessed / totalOriginal) * 100) : 0;

    dom.summaryOriginal.textContent = formatSize(totalOriginal);
    dom.summaryProcessed.textContent = formatSize(totalProcessed);
    dom.summarySaved.textContent = (savedPercent > 0 ? '-' : '+') + Math.abs(savedPercent) + '%';

    dom.resultsGrid.innerHTML = results
      .map(
        (r, i) => `
      <div class="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden animate-slide-up">
        <div class="aspect-video bg-gray-100 dark:bg-slate-700 flex items-center justify-center overflow-hidden">
          <img src="${r.url}" alt="${r.name}" class="w-full h-full object-contain">
        </div>
        <div class="p-3">
          <p class="text-sm font-medium text-slate-700 dark:text-slate-300 truncate mb-1">${stripExt(r.name)}.${ext}</p>
          <div class="flex items-center justify-between text-xs text-slate-400 dark:text-slate-500 mb-3">
            <span>${formatSize(r.originalSize)} → ${formatSize(r.blob.size)}</span>
            <span class="${r.blob.size <= r.originalSize ? 'text-accent' : 'text-orange-500'}">${r.blob.size <= r.originalSize ? '-' : '+'}${Math.abs(Math.round((1 - r.blob.size / r.originalSize) * 100))}%</span>
          </div>
          <button onclick="app.downloadSingle(${i})" class="w-full py-1.5 text-sm font-medium text-primary border border-primary/30 rounded-lg hover:bg-primary/5 dark:hover:bg-primary/10 transition-colors cursor-pointer flex items-center justify-center gap-1">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            下載
          </button>
        </div>
      </div>
    `
      )
      .join('');
  }

  // ==================== LAZY LOAD HEIC2ANY ====================
  let heic2anyLoaded = false;

  function loadHeic2Any() {
    if (heic2anyLoaded) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
      script.onload = () => {
        heic2anyLoaded = true;
        resolve();
      };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  // ==================== IMAGE PROCESSING ====================
  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load image'));
      if (typeof source === 'string') {
        img.src = source;
      } else {
        img.src = URL.createObjectURL(source);
      }
    });
  }

  async function processFile(entry) {
    const format = dom.outputFormat.value;
    const quality = dom.toggleQuality.checked ? parseInt(dom.qualitySlider.value) / 100 : 0.92;
    const doResize = dom.toggleResize.checked;
    const doWatermark = dom.toggleWatermark.checked && dom.watermarkText.value.trim();

    let img;

    // Load image (handle HEIC)
    if (isHEIC(entry.file)) {
      await loadHeic2Any();
      const converted = await heic2any({ blob: entry.file, toType: 'image/png' });
      const blob = Array.isArray(converted) ? converted[0] : converted;
      img = await loadImage(blob);
    } else if (entry.cropped) {
      img = await loadImage(entry.cropped);
    } else {
      img = await loadImage(entry.file);
    }

    // Determine output dimensions
    let outW = img.naturalWidth;
    let outH = img.naturalHeight;

    if (doResize) {
      const targetW = parseInt(dom.resizeWidth.value) || 0;
      const targetH = parseInt(dom.resizeHeight.value) || 0;

      if (targetW && targetH) {
        outW = targetW;
        outH = targetH;
      } else if (targetW) {
        outH = Math.round((targetW / img.naturalWidth) * img.naturalHeight);
        outW = targetW;
      } else if (targetH) {
        outW = Math.round((targetH / img.naturalHeight) * img.naturalWidth);
        outH = targetH;
      }
    }

    // Draw to canvas
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');

    // White background for JPEG (no transparency)
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
    }

    ctx.drawImage(img, 0, 0, outW, outH);

    // Watermark
    if (doWatermark) {
      drawWatermark(ctx, outW, outH);
    }

    // Export
    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, format, quality);
    });

    return blob;
  }

  function drawWatermark(ctx, width, height) {
    const text = dom.watermarkText.value.trim();
    if (!text) return;

    const size = parseInt(dom.watermarkSize.value) || 32;
    const opacity = (parseInt(dom.watermarkOpacity.value) || 30) / 100;
    const position = dom.watermarkPosition.value;
    const color = settings.watermarkColor;

    // Scale font size based on image dimensions
    const scaleFactor = Math.min(width, height) / 800;
    const fontSize = Math.max(12, Math.round(size * scaleFactor));
    const padding = Math.round(fontSize * 1.2);

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.font = `bold ${fontSize}px "Outfit", "Work Sans", system-ui, sans-serif`;
    ctx.fillStyle = color;

    const metrics = ctx.measureText(text);
    const textW = metrics.width;
    const textH = fontSize;

    let x, y;
    switch (position) {
      case 'top-left':
        x = padding;
        y = padding + textH;
        break;
      case 'top-right':
        x = width - textW - padding;
        y = padding + textH;
        break;
      case 'bottom-left':
        x = padding;
        y = height - padding;
        break;
      case 'bottom-right':
        x = width - textW - padding;
        y = height - padding;
        break;
      case 'center':
        x = (width - textW) / 2;
        y = (height + textH) / 2;
        break;
      default:
        x = width - textW - padding;
        y = height - padding;
    }

    // Drop shadow for readability
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = fontSize / 4;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1;

    ctx.fillText(text, x, y);
    ctx.restore();
  }

  async function processAll() {
    if (files.length === 0) return;

    // Show progress
    dom.progressModal.classList.remove('hidden');
    dom.progressBar.style.width = '0%';
    dom.progressText.textContent = `正在處理第 0 / ${files.length} 張`;
    dom.progressFile.textContent = '-';

    // Clean old results
    results.forEach((r) => {
      if (r.url) URL.revokeObjectURL(r.url);
    });
    results = [];

    const format = dom.outputFormat.value;
    const ext = getExtFromMime(format);

    for (let i = 0; i < files.length; i++) {
      const entry = files[i];
      dom.progressText.textContent = `正在處理第 ${i + 1} / ${files.length} 張`;
      dom.progressFile.textContent = entry.name;
      dom.progressBar.style.width = `${((i + 0.5) / files.length) * 100}%`;

      try {
        const blob = await processFile(entry);
        const url = URL.createObjectURL(blob);
        results.push({
          name: entry.name,
          originalSize: entry.size,
          blob,
          url,
          ext,
        });
      } catch (err) {
        console.error('Failed to process:', entry.name, err);
        results.push({
          name: entry.name,
          originalSize: entry.size,
          blob: new Blob([]),
          url: '',
          ext,
          error: true,
        });
      }

      dom.progressBar.style.width = `${((i + 1) / files.length) * 100}%`;

      // Allow UI to update
      await new Promise((r) => setTimeout(r, 50));
    }

    // Hide progress, show results
    dom.progressModal.classList.add('hidden');
    renderResults();
    showResults();
  }

  // ==================== CROP ====================
  function openCrop(fileId) {
    const entry = files.find((f) => f.id === fileId);
    if (!entry) return;

    cropFileId = fileId;

    // Use cropped version if exists, otherwise original thumbnail or file
    const src = entry.cropped
      ? URL.createObjectURL(entry.cropped)
      : entry.thumbnail || URL.createObjectURL(entry.file);

    dom.cropImage.src = src;
    dom.cropModal.classList.remove('hidden');

    // Wait for image to load, then init cropper
    dom.cropImage.onload = () => {
      if (cropperInstance) {
        cropperInstance.destroy();
      }
      cropperInstance = new Cropper(dom.cropImage, {
        viewMode: 1,
        dragMode: 'move',
        responsive: true,
        restore: false,
        guides: true,
        center: true,
        highlight: false,
        background: true,
        autoCropArea: 0.9,
      });
    };

    // Reset ratio buttons
    $$('.crop-ratio').forEach((btn) => {
      btn.classList.remove('bg-primary', 'text-white');
      btn.classList.add('bg-gray-100', 'dark:bg-slate-700', 'text-slate-700', 'dark:text-slate-300');
    });
    const freeBtn = $('.crop-ratio[data-ratio="NaN"]');
    if (freeBtn) {
      freeBtn.classList.add('bg-primary', 'text-white');
      freeBtn.classList.remove('bg-gray-100', 'dark:bg-slate-700', 'text-slate-700', 'dark:text-slate-300');
    }
  }

  function closeCrop() {
    if (cropperInstance) {
      cropperInstance.destroy();
      cropperInstance = null;
    }
    cropFileId = null;
    dom.cropModal.classList.add('hidden');
    dom.cropImage.src = '';
  }

  function confirmCrop() {
    if (!cropperInstance || cropFileId === null) return;

    const canvas = cropperInstance.getCroppedCanvas({
      maxWidth: 4096,
      maxHeight: 4096,
    });

    canvas.toBlob((blob) => {
      const entry = files.find((f) => f.id === cropFileId);
      if (entry && blob) {
        // Clean old cropped thumbnail
        if (entry.cropped) URL.revokeObjectURL(entry.thumbnail);

        entry.cropped = blob;
        entry.thumbnail = URL.createObjectURL(blob);
        renderFileGrid();
      }
      closeCrop();
    }, 'image/png');
  }

  function setCropRatio(ratio) {
    if (!cropperInstance) return;
    cropperInstance.setAspectRatio(ratio);

    // Update button styles
    $$('.crop-ratio').forEach((btn) => {
      const isActive = parseFloat(btn.dataset.ratio) === ratio || (isNaN(ratio) && isNaN(parseFloat(btn.dataset.ratio)));
      if (isActive) {
        btn.classList.add('bg-primary', 'text-white');
        btn.classList.remove('bg-gray-100', 'dark:bg-slate-700', 'text-slate-700', 'dark:text-slate-300');
      } else {
        btn.classList.remove('bg-primary', 'text-white');
        btn.classList.add('bg-gray-100', 'dark:bg-slate-700', 'text-slate-700', 'dark:text-slate-300');
      }
    });
  }

  // ==================== DOWNLOAD ====================
  function downloadSingle(index) {
    if (!results[index]) return;
    const r = results[index];
    const fileName = stripExt(r.name) + '.' + r.ext;
    saveAs(r.blob, fileName);
  }

  async function downloadAll() {
    if (results.length === 0) return;

    if (results.length === 1) {
      downloadSingle(0);
      return;
    }

    const zip = new JSZip();
    const ext = results[0].ext;

    results.forEach((r) => {
      if (!r.error) {
        zip.file(stripExt(r.name) + '.' + ext, r.blob);
      }
    });

    const content = await zip.generateAsync({ type: 'blob' });
    saveAs(content, 'image-change-output.zip');
  }

  // ==================== DRAG & DROP ====================
  function setupDropZone(element, onDrop) {
    let dragCounter = 0;

    element.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCounter++;
      element.classList.add('drag-over');
    });

    element.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    element.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        element.classList.remove('drag-over');
      }
    });

    element.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      element.classList.remove('drag-over');
      if (e.dataTransfer.files.length) {
        onDrop(e.dataTransfer.files);
      }
    });
  }

  // ==================== TOGGLE PANELS ====================
  function setupToggle(toggle, panel) {
    toggle.addEventListener('change', () => {
      if (toggle.checked) {
        panel.classList.remove('hidden');
      } else {
        panel.classList.add('hidden');
      }
    });
  }

  // ==================== ASPECT RATIO LOCK ====================
  let lastChangedDimension = null;

  function handleResizeWidth() {
    lastChangedDimension = 'width';
    if (!settings.lockRatio || files.length === 0) return;

    const first = files[0];
    if (!first.thumbnail) return;

    const img = new Image();
    img.src = first.thumbnail;
    img.onload = () => {
      const ratio = img.naturalHeight / img.naturalWidth;
      const w = parseInt(dom.resizeWidth.value);
      if (w && ratio) {
        dom.resizeHeight.value = Math.round(w * ratio);
      }
    };
  }

  function handleResizeHeight() {
    lastChangedDimension = 'height';
    if (!settings.lockRatio || files.length === 0) return;

    const first = files[0];
    if (!first.thumbnail) return;

    const img = new Image();
    img.src = first.thumbnail;
    img.onload = () => {
      const ratio = img.naturalWidth / img.naturalHeight;
      const h = parseInt(dom.resizeHeight.value);
      if (h && ratio) {
        dom.resizeWidth.value = Math.round(h * ratio);
      }
    };
  }

  function toggleLockRatio() {
    settings.lockRatio = !settings.lockRatio;
    const svg = dom.btnLockRatio.querySelector('svg');
    if (settings.lockRatio) {
      svg.innerHTML = '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>';
      dom.btnLockRatio.classList.add('text-primary');
      dom.btnLockRatio.classList.remove('text-slate-400');
    } else {
      svg.innerHTML = '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 5-5 5 5 0 0 1 4.78 3.53"/>';
      dom.btnLockRatio.classList.remove('text-primary');
      dom.btnLockRatio.classList.add('text-slate-400');
    }
  }

  // ==================== WATERMARK COLOR ====================
  function setupWatermarkColors() {
    $$('.watermark-color').forEach((btn) => {
      btn.addEventListener('click', () => {
        settings.watermarkColor = btn.dataset.color;
        $$('.watermark-color').forEach((b) => {
          b.classList.remove('ring-2', 'ring-primary', 'ring-offset-2', 'dark:ring-offset-slate-800');
        });
        btn.classList.add('ring-2', 'ring-primary', 'ring-offset-2', 'dark:ring-offset-slate-800');
      });
    });
  }

  // ==================== EVENT LISTENERS ====================
  function init() {
    initTheme();
    registerSW();

    // Theme toggle
    dom.btnTheme.addEventListener('click', toggleTheme);

    // PWA install
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    dom.btnInstall.addEventListener('click', installPWA);

    // Main drop zone
    setupDropZone(dom.dropZoneMain, addFiles);
    dom.dropZoneMain.addEventListener('click', () => dom.fileInputMain.click());
    dom.dropZoneMain.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        dom.fileInputMain.click();
      }
    });
    dom.fileInputMain.addEventListener('change', (e) => {
      if (e.target.files.length) addFiles(e.target.files);
      e.target.value = '';
    });

    // Mini drop zone
    setupDropZone(dom.dropZoneMini, addFiles);
    dom.dropZoneMini.addEventListener('click', () => dom.fileInputAdd.click());

    // Add more button
    dom.btnAddMore.addEventListener('click', () => dom.fileInputAdd.click());
    dom.fileInputAdd.addEventListener('change', (e) => {
      if (e.target.files.length) addFiles(e.target.files);
      e.target.value = '';
    });

    // Clear all
    dom.btnClearAll.addEventListener('click', clearAllFiles);

    // Toggle panels
    setupToggle(dom.toggleQuality, dom.qualityOptions);
    setupToggle(dom.toggleResize, dom.resizeOptions);
    setupToggle(dom.toggleWatermark, dom.watermarkOptions);

    // Quality slider
    dom.qualitySlider.addEventListener('input', () => {
      dom.qualityValue.textContent = dom.qualitySlider.value + '%';
    });

    // Watermark size/opacity sliders
    dom.watermarkSize.addEventListener('input', () => {
      dom.watermarkSizeValue.textContent = dom.watermarkSize.value;
    });
    dom.watermarkOpacity.addEventListener('input', () => {
      dom.watermarkOpacityValue.textContent = dom.watermarkOpacity.value + '%';
    });

    // Watermark colors
    setupWatermarkColors();

    // Resize inputs
    dom.resizeWidth.addEventListener('input', handleResizeWidth);
    dom.resizeHeight.addEventListener('input', handleResizeHeight);
    dom.btnLockRatio.addEventListener('click', toggleLockRatio);

    // Process button
    dom.btnProcess.addEventListener('click', processAll);

    // Results
    dom.btnBack.addEventListener('click', () => {
      showWorkspace();
    });
    dom.btnDownloadAll.addEventListener('click', downloadAll);

    // Crop modal
    dom.btnCropClose.addEventListener('click', closeCrop);
    dom.btnCropCancel.addEventListener('click', closeCrop);
    dom.btnCropConfirm.addEventListener('click', confirmCrop);
    $$('.crop-ratio').forEach((btn) => {
      btn.addEventListener('click', () => setCropRatio(parseFloat(btn.dataset.ratio)));
    });

    // Close crop modal on escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!dom.cropModal.classList.contains('hidden')) closeCrop();
      }
    });

    // Also allow dropping on the whole page when workspace is active
    setupDropZone(document.body, (fileList) => {
      if (!dom.viewWorkspace.classList.contains('hidden') || !dom.viewUpload.classList.contains('hidden')) {
        addFiles(fileList);
      }
    });

    // Generate PWA icons on first load
    generatePWAIcons();
  }

  // ==================== GENERATE PWA ICONS ====================
  async function generatePWAIcons() {
    try {
      const img = new Image();
      img.src = 'icon.svg';
      await img.decode();

      for (const size of [192, 512]) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);

        canvas.toBlob((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          const link = document.createElement('link');
          link.rel = size === 192 ? 'apple-touch-icon' : 'icon';
          link.sizes = `${size}x${size}`;
          link.href = url;
          document.head.appendChild(link);
        }, 'image/png');
      }
    } catch {
      // SVG icon loading failed, not critical
    }
  }

  // ==================== PUBLIC API ====================
  window.app = {
    removeFile,
    openCrop,
    downloadSingle,
  };

  // ==================== INIT ====================
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
