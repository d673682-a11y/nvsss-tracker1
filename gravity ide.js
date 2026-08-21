/**
 * Login Page
 */
App.registerPage('login', (container) => {
    container.innerHTML = `
    <div class="login-container">
      <div class="login-card">
        <div class="login-logo">
          <div class="logo-icon">
            <i data-lucide="school" style="color:white;width:32px;height:32px"></i>
          </div>
          <h1>NVSS Tracker</h1>
          <p>School Attendance Management System</p>
        </div>

        <form id="login-form">
          <div class="form-group">
            <label class="form-label" for="login-username">Username</label>
            <input type="text" class="form-input" id="login-username" placeholder="Enter your username" required autocomplete="username">
          </div>
          <div class="form-group">
            <label class="form-label" for="login-password">Password</label>
            <input type="password" class="form-input" id="login-password" placeholder="Enter your password" required autocomplete="current-password">
          </div>
          <button type="submit" class="btn btn-primary btn-block btn-lg" id="login-btn">
            <i data-lucide="log-in"></i>
            Sign In
          </button>
        </form>

        <div style="margin-top:var(--space-xl);padding-top:var(--space-lg);border-top:1px solid var(--border-subtle)">
          <p class="text-xs text-muted text-center" style="margin-bottom:var(--space-sm)">Demo Credentials</p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-sm)">
            <button class="btn btn-ghost btn-sm" onclick="document.getElementById('login-username').value='admin';document.getElementById('login-password').value='admin123'">
              <i data-lucide="shield" style="width:14px;height:14px"></i> Admin
            </button>
            <button class="btn btn-ghost btn-sm" onclick="document.getElementById('login-username').value='t.johnson';document.getElementById('login-password').value='teacher123'">
              <i data-lucide="book-open" style="width:14px;height:14px"></i> Teacher
            </button>
            <button class="btn btn-ghost btn-sm" onclick="document.getElementById('login-username').value='p.smith';document.getElementById('login-password').value='parent123'">
              <i data-lucide="heart" style="width:14px;height:14px"></i> Parent
            </button>
            <button class="btn btn-ghost btn-sm" onclick="document.getElementById('login-username').value='emma.wilson';document.getElementById('login-password').value='student123'">
              <i data-lucide="graduation-cap" style="width:14px;height:14px"></i> Student
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

    const form = document.getElementById('login-form');
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('login-btn');
        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;

        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Signing in...';
        if (typeof lucide !== 'undefined') lucide.createIcons();

        try {
            await App.login(username, password);
        } catch (err) {
            Components.toast(err.message || 'Login failed', 'error');
            btn.disabled = false;
            btn.innerHTML = '<i data-lucide="log-in"></i> Sign In';
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    });
});
