/**
 * Profile Page — View profile and display QR code (for students)
 */
App.registerPage('profile', async (container) => {
  const user = App.user;
  const isStudent = user.role === 'student';

  container.innerHTML = `
    ${Components.pageHeader('My Profile', 'View your account information')}

    <div style="display:grid;grid-template-columns:${isStudent ? '1fr 1fr' : '1fr'};gap:var(--space-xl);max-width:800px">
      <div class="card">
        <div class="text-center" style="margin-bottom:var(--space-lg)">
          ${Components.avatar(user.full_name, 72)}
          <h2 style="margin-top:var(--space-md);font-size:1.3rem">${user.full_name}</h2>
          <div style="margin-top:var(--space-sm)">${Components.roleBadge(user.role)}</div>
        </div>

        <div style="border-top:1px solid var(--border-subtle);padding-top:var(--space-lg)">
          <div style="margin-bottom:var(--space-md)">
            <label class="text-xs text-muted">Username</label>
            <p style="font-weight:500">${user.username}</p>
          </div>
          <div style="margin-bottom:var(--space-md)">
            <label class="text-xs text-muted">Email</label>
            <p style="font-weight:500">${user.email || 'Not set'}</p>
          </div>
          <div style="margin-bottom:var(--space-md)">
            <label class="text-xs text-muted">Phone</label>
            <p style="font-weight:500">${user.phone || 'Not set'}</p>
          </div>
          ${isStudent && user.studentInfo ? `
            <div style="margin-bottom:var(--space-md)">
              <label class="text-xs text-muted">Class</label>
              <p style="font-weight:500">${user.studentInfo.class_name || 'Unassigned'} ${user.studentInfo.section || ''}</p>
            </div>
            <div>
              <label class="text-xs text-muted">Roll Number</label>
              <p style="font-weight:500">${user.studentInfo.roll_number || '-'}</p>
            </div>
          ` : ''}
        </div>

        <div style="margin-top:var(--space-lg);border-top:1px solid var(--border-subtle);padding-top:var(--space-lg)">
          <button class="btn btn-secondary btn-block" onclick="openChangePasswordModal()">
            <i data-lucide="key"></i> Change Password
          </button>
          <button class="btn btn-danger btn-block mt-sm" onclick="App.logout()">
            <i data-lucide="log-out"></i> Sign Out
          </button>
        </div>
      </div>

      ${isStudent ? `
        <div class="card">
          <div class="card-header">
            <h3>My QR Code</h3>
          </div>
          <div class="text-center" id="profile-qr-container">
            <p class="text-muted text-sm">Loading QR code...</p>
          </div>
          <div class="text-center mt-md">
            <p class="text-sm text-muted">Show this QR code to your teacher<br>to check in for attendance</p>
          </div>
        </div>
      ` : ''}
    </div>
  `;

  // Load QR for students
  if (isStudent && user.studentInfo) {
    try {
      const data = await App.api(`/api/students/${user.studentInfo.id}/qrcode`);
      const qrContainer = document.getElementById('profile-qr-container');
      if (qrContainer && data) {
        qrContainer.innerHTML = `
          <div class="qr-display" style="margin:var(--space-lg) auto">
            <img src="${data.qrcode}" alt="My QR Code" width="250" height="250">
          </div>
          <p class="text-xs text-muted mt-sm">UUID: ${data.student_uuid}</p>
          <button class="btn btn-secondary btn-sm mt-md" onclick="downloadQR('${data.qrcode}', '${user.full_name.replace(/'/g, "\\'")}')">
            <i data-lucide="download" style="width:14px;height:14px"></i> Download
          </button>
        `;
        if (typeof lucide !== 'undefined') lucide.createIcons();
      }
    } catch (e) {
      console.error('Failed to load QR:', e);
    }
  }
});

function openChangePasswordModal() {
  const body = `
    <div class="form-group">
      <label class="form-label">Current Password</label>
      <input type="password" class="form-input" id="cp-current" placeholder="Enter current password">
    </div>
    <div class="form-group">
      <label class="form-label">New Password</label>
      <input type="password" class="form-input" id="cp-new" placeholder="Enter new password">
    </div>
    <div class="form-group">
      <label class="form-label">Confirm New Password</label>
      <input type="password" class="form-input" id="cp-confirm" placeholder="Confirm new password">
    </div>
  `;

  const footer = `
    <button class="btn btn-secondary" onclick="Components.closeModal()">Cancel</button>
    <button class="btn btn-primary" onclick="submitChangePassword()">Update Password</button>
  `;

  Components.openModal('Change Password', body, footer);
}

async function submitChangePassword() {
  const newPw = document.getElementById('cp-new').value;
  const confirmPw = document.getElementById('cp-confirm').value;

  if (!newPw) {
    Components.toast('New password is required', 'warning');
    return;
  }
  if (newPw !== confirmPw) {
    Components.toast('Passwords do not match', 'error');
    return;
  }

  try {
    await App.api(`/api/users/${App.user.id}/password`, { method: 'PUT', body: { password: newPw } });
    Components.closeModal();
    Components.toast('Password updated successfully', 'success');
  } catch (err) {
    Components.toast(err.message, 'error');
  }
}

// downloadQR might already be defined in students.js, but define a fallback
if (typeof downloadQR === 'undefined') {
  function downloadQR(dataUrl, name) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `qr_${name.replace(/\s+/g, '_')}.png`;
    a.click();
  }
}
