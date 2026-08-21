/**
 * QR & Barcode Scanner Page
 * Supports QR codes AND barcodes: Code 128, Code 39, EAN-13, EAN-8, UPC-A, UPC-E, Code 93, Codabar, ITF
 */
let html5QrScanner = null;

App.registerPage('scanner', async (container) => {
  container.innerHTML = `
    ${Components.pageHeader('QR & Barcode Scanner', 'Scan student ID cards (QR codes or barcodes) to record attendance',
      `<button class="btn btn-secondary" onclick="App.navigate('attendance')">
        <i data-lucide="clipboard-check"></i> View Attendance
      </button>`
    )}

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-xl);align-items:start">
      <div>
        <div class="card">
          <div class="card-header">
            <h3><i data-lucide="camera" style="width:18px;height:18px;vertical-align:middle;margin-right:8px"></i>Camera Scanner</h3>
            <div class="flex gap-sm">
              <button class="btn btn-primary btn-sm" id="start-scan-btn" onclick="startScanner()">
                <i data-lucide="play"></i> Start
              </button>
              <button class="btn btn-secondary btn-sm" id="stop-scan-btn" onclick="stopScanner()" style="display:none">
                <i data-lucide="square"></i> Stop
              </button>
            </div>
          </div>
          <div class="scanner-viewport" id="scanner-viewport">
            <div id="qr-reader" style="width:100%"></div>
          </div>
          <div style="margin-top:var(--space-md);display:flex;align-items:center;justify-content:center;gap:var(--space-sm);flex-wrap:wrap">
            <span class="badge badge-present" style="font-size:0.6rem;padding:2px 8px">QR Code</span>
            <span class="badge badge-teacher" style="font-size:0.6rem;padding:2px 8px">Code 128</span>
            <span class="badge badge-teacher" style="font-size:0.6rem;padding:2px 8px">Code 39</span>
            <span class="badge badge-teacher" style="font-size:0.6rem;padding:2px 8px">EAN-13</span>
            <span class="badge badge-parent" style="font-size:0.6rem;padding:2px 8px">UPC-A</span>
            <span class="badge badge-parent" style="font-size:0.6rem;padding:2px 8px">ITF</span>
          </div>
          <p class="text-xs text-muted mt-sm text-center">Point the camera at a student's QR code or barcode</p>
        </div>

        <div class="card mt-lg">
          <div class="card-header">
            <h3>Manual Entry</h3>
          </div>
          <div style="display:flex;gap:var(--space-sm)">
            <input type="text" class="form-input" id="manual-uuid" placeholder="Enter student UUID or barcode number">
            <button class="btn btn-primary" onclick="manualScan()">
              <i data-lucide="send"></i> Submit
            </button>
          </div>
        </div>
      </div>

      <div>
        <div class="card" id="scan-status">
          <div class="card-header">
            <h3>Scan Results</h3>
          </div>
          <div class="text-center" style="padding:var(--space-2xl)">
            <i data-lucide="scan-line" style="width:48px;height:48px;color:var(--text-tertiary);opacity:0.3"></i>
            <p class="text-muted mt-md">Waiting for scan...</p>
          </div>
        </div>

        <div class="card mt-lg">
          <div class="card-header">
            <h3>Today's Scans</h3>
            <span class="badge badge-present" id="scan-count">0</span>
          </div>
          <div id="scan-history"></div>
        </div>
      </div>
    </div>
  `;

  loadTodayScans();
});

/**
 * Supported barcode formats for html5-qrcode
 */
const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.ITF,
];

async function startScanner() {
  const startBtn = document.getElementById('start-scan-btn');
  const stopBtn = document.getElementById('stop-scan-btn');

  try {
    html5QrScanner = new Html5Qrcode('qr-reader', {
      formatsToSupport: SUPPORTED_FORMATS,
      verbose: false
    });

    await html5QrScanner.start(
      { facingMode: 'environment' },
      {
        fps: 10,
        qrbox: { width: 250, height: 250 },
        aspectRatio: 1.0,
        formatsToSupport: SUPPORTED_FORMATS
      },
      onScanSuccess,
      () => {} // ignore scan failures
    );
    startBtn.style.display = 'none';
    stopBtn.style.display = 'inline-flex';
  } catch (err) {
    Components.toast('Camera access denied or not available', 'error');
    console.error('Scanner error:', err);
  }
}

function stopScanner() {
  if (html5QrScanner) {
    html5QrScanner.stop().then(() => {
      html5QrScanner.clear();
      html5QrScanner = null;
    }).catch(console.error);
  }
  const startBtn = document.getElementById('start-scan-btn');
  const stopBtn = document.getElementById('stop-scan-btn');
  if (startBtn) startBtn.style.display = 'inline-flex';
  if (stopBtn) stopBtn.style.display = 'none';
}

let lastScanTime = 0;
async function onScanSuccess(decodedText, decodedResult) {
  // Debounce: prevent rapid duplicate scans
  const now = Date.now();
  if (now - lastScanTime < 3000) return;
  lastScanTime = now;

  // Determine the scan method based on detected format
  let scanMethod = 'qr_scan';
  let formatName = 'QR Code';

  if (decodedResult && decodedResult.result && decodedResult.result.format) {
    const format = decodedResult.result.format;
    if (format.formatName !== 'QR_CODE') {
      scanMethod = 'barcode_scan';
      formatName = format.formatName.replace(/_/g, ' ');
    }
  }

  // Play a beep sound
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.frequency.value = scanMethod === 'barcode_scan' ? 600 : 800;
    oscillator.type = 'sine';
    gainNode.gain.value = 0.3;
    oscillator.start();
    setTimeout(() => { oscillator.stop(); audioCtx.close(); }, 150);
  } catch(e) {}

  await processScan(decodedText, scanMethod, formatName);
}

async function manualScan() {
  const input = document.getElementById('manual-uuid');
  const uuid = input.value.trim();
  if (!uuid) {
    Components.toast('Please enter a student UUID or barcode number', 'warning');
    return;
  }
  await processScan(uuid, 'manual', 'Manual Entry');
  input.value = '';
}

async function processScan(studentUuid, method = 'qr_scan', formatName = 'QR Code') {
  const statusContainer = document.getElementById('scan-status');

  try {
    const result = await App.api('/api/attendance/scan', {
      method: 'POST',
      body: { student_uuid: studentUuid, method },
    });

    if (!result) return;

    const student = result.student;
    const isDuplicate = result.duplicate;

    // Method icon and label
    const methodIcon = method === 'barcode_scan' ? 'barcode' : method === 'qr_scan' ? 'qr-code' : 'keyboard';
    const methodLabel = formatName;

    statusContainer.innerHTML = `
      <div class="scan-result ${isDuplicate ? 'duplicate' : ''}">
        <div class="scan-success-icon" style="${isDuplicate ? 'background:var(--color-warning-bg);color:var(--color-warning)' : ''}">
          <i data-lucide="${isDuplicate ? 'alert-triangle' : 'check'}" style="width:28px;height:28px"></i>
        </div>
        <h3 style="margin-bottom:var(--space-xs)">${student.full_name}</h3>
        <p class="text-sm text-muted">${student.class_name || 'No class'} ${student.section || ''}</p>
        <div style="margin-top:var(--space-md);display:flex;align-items:center;justify-content:center;gap:var(--space-sm)">
          ${Components.badge(result.attendance?.status || 'present')}
          <span class="badge badge-teacher" style="font-size:0.6rem;padding:2px 8px">
            <i data-lucide="${methodIcon}" style="width:10px;height:10px;vertical-align:middle;margin-right:2px"></i>
            ${methodLabel}
          </span>
        </div>
        <p class="text-sm mt-sm" style="color:${isDuplicate ? 'var(--color-warning)' : 'var(--color-success)'}">
          ${result.message}
        </p>
      </div>
    `;

    if (typeof lucide !== 'undefined') lucide.createIcons();

    Components.toast(result.message, isDuplicate ? 'warning' : 'success');

    // Refresh today's scan list
    loadTodayScans();
  } catch (err) {
    statusContainer.innerHTML = `
      <div class="scan-result" style="border-color:var(--color-danger-border)">
        <div class="scan-success-icon" style="background:var(--color-danger-bg);color:var(--color-danger)">
          <i data-lucide="x" style="width:28px;height:28px"></i>
        </div>
        <p class="text-danger" style="font-weight:600">${err.message}</p>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    Components.toast(err.message, 'error');
  }
}

async function loadTodayScans() {
  const today = new Date().toISOString().split('T')[0];
  try {
    const records = await App.api(`/api/attendance?date=${today}`);
    const container = document.getElementById('scan-history');
    const countEl = document.getElementById('scan-count');

    if (!container) return;

    if (countEl) countEl.textContent = records?.length || 0;

    if (!records || records.length === 0) {
      container.innerHTML = '<p class="text-muted text-sm" style="padding:var(--space-md)">No scans today</p>';
      return;
    }

    container.innerHTML = records.slice(0, 20).map(r => {
      const methodIcon = r.method === 'barcode_scan' ? '📊' : r.method === 'qr_scan' ? '📱' : '✏️';
      return `
        <div class="activity-item">
          <div class="activity-dot ${r.status}"></div>
          <div style="flex:1">
            <div style="font-size:0.8rem;font-weight:500">${r.student_name}</div>
            <div class="text-xs text-muted">${r.class_name || ''} ${r.section || ''}</div>
          </div>
          ${Components.badge(r.status)}
          <span class="text-xs text-muted" title="${r.method}">${methodIcon}</span>
          <span class="text-xs text-muted">${new Date(r.scan_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      `;
    }).join('');
  } catch (e) {
    console.error('Failed to load today scans:', e);
  }
}

// Clean up scanner when navigating away
window.addEventListener('hashchange', () => {
  if (html5QrScanner) {
    html5QrScanner.stop().catch(() => {});
    html5QrScanner = null;
  }
});
