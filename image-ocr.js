/**
 * 图片 OCR 识别 — 拖入装箱单/表格截图，提取文字供解析器处理
 * 依赖 Tesseract.js（浏览器端离线识别）
 */

let ocrWorker = null;
let ocrBusy = false;

function isOcrBusy() {
  return ocrBusy;
}

async function getOcrWorker(onProgress) {
  if (ocrWorker) return ocrWorker;
  if (typeof Tesseract === 'undefined') {
    throw new Error('OCR 引擎未加载，请检查网络后刷新页面');
  }
  ocrWorker = await Tesseract.createWorker('chi_sim+eng', 1, {
    logger: (m) => {
      if (onProgress && m.status) onProgress(m);
    },
  });
  await ocrWorker.setParameters({
    tessedit_pageseg_mode: Tesseract.PSM ? Tesseract.PSM.AUTO : '3',
  });
  return ocrWorker;
}

async function recognizeImageFile(file, onProgress) {
  const worker = await getOcrWorker(onProgress);
  const { data } = await worker.recognize(file);
  return typeof normalizeOcrText === 'function'
    ? normalizeOcrText(data.text)
    : data.text;
}

function formatOcrProgress(m) {
  if (m.status === 'recognizing text') {
    return `识别中 ${Math.round((m.progress || 0) * 100)}%`;
  }
  if (m.status === 'loading language traineddata') {
    return '加载中文识别模型…';
  }
  if (m.status === 'initializing api') {
    return '初始化 OCR…';
  }
  return '处理图片中…';
}

async function processImageFiles(files, callbacks = {}) {
  const { onProgress, onText, onPreview, onDone, onError } = callbacks;
  if (ocrBusy) {
    onError?.('正在识别上一张图片，请稍候');
    return [];
  }

  const imageFiles = [...files].filter(f => f.type.startsWith('image/'));
  if (!imageFiles.length) {
    onError?.('请拖入图片文件（PNG、JPG 等）');
    return [];
  }

  ocrBusy = true;
  const results = [];

  try {
    for (let i = 0; i < imageFiles.length; i++) {
      const file = imageFiles[i];
      onPreview?.(file, i, imageFiles.length);

      const text = await recognizeImageFile(file, (m) => {
        onProgress?.(`${formatOcrProgress(m)}（${i + 1}/${imageFiles.length}）`);
      });

      results.push({ file, text });
      onText?.(text, file, i);
    }
    onDone?.(results);
    return results;
  } catch (err) {
    onError?.(err.message || '图片识别失败');
    return results;
  } finally {
    ocrBusy = false;
  }
}

function appendRecognizedText(textarea, text, fileName) {
  const header = `\n\n--- 图片识别: ${fileName} ---\n`;
  const current = textarea.value.trim();
  textarea.value = current ? `${current}${header}${text}` : text;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { processImageFiles, recognizeImageFile, formatOcrProgress };
}
