// Dashboard client-side logic — handles navigation, uploads, job listing, and result display
(function () {
  'use strict';

  // ─── DOM References ────────────────────────────
  const navItems = document.querySelectorAll('.nav-item');
  const views = document.querySelectorAll('.view');
  const pageTitle = document.getElementById('pageTitle');
  const pageSubtitle = document.getElementById('pageSubtitle');
  const refreshBtn = document.getElementById('refreshBtn');

  // Stats
  const totalJobsEl = document.getElementById('totalJobs');
  const completedJobsEl = document.getElementById('completedJobs');
  const processingJobsEl = document.getElementById('processingJobs');
  const failedJobsEl = document.getElementById('failedJobs');

  // Table
  const jobsTableBody = document.getElementById('jobsTableBody');

  // Upload
  const uploadZone = document.getElementById('uploadZone');
  const fileInput = document.getElementById('fileInput');
  const uploadProgress = document.getElementById('uploadProgress');
  const progressFill = document.getElementById('progressFill');
  const progressText = document.getElementById('progressText');

  // Modal
  const modalOverlay = document.getElementById('modalOverlay');
  const modalClose = document.getElementById('modalClose');
  const modalBody = document.getElementById('modalBody');

  // ─── State ─────────────────────────────────────
  let jobs = [];
  let autoRefreshInterval = null;

  // ─── Navigation ────────────────────────────────
  const viewConfig = {
    dashboard: { title: 'Dashboard', subtitle: 'Overview of all processing jobs' },
    upload: { title: 'Upload Image', subtitle: 'Submit a vehicle image for quality analysis' },
  };

  navItems.forEach((item) => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const view = item.dataset.view;
      switchView(view);
    });
  });

  function switchView(viewName) {
    navItems.forEach((n) => n.classList.remove('active'));
    views.forEach((v) => v.classList.remove('active'));

    document.querySelector(`[data-view="${viewName}"]`).classList.add('active');
    document.getElementById(`${viewName}View`).classList.add('active');

    const config = viewConfig[viewName];
    pageTitle.textContent = config.title;
    pageSubtitle.textContent = config.subtitle;
  }

  // ─── Fetch Jobs ────────────────────────────────
  async function fetchJobs() {
    try {
      const res = await fetch('/api/jobs');
      const data = await res.json();
      jobs = data.jobs || [];
      renderStats();
      renderTable();
      updateSystemStatus(true);

      // If any jobs are pending/processing, auto-refresh every 3s
      const hasActive = jobs.some((j) => j.status === 'pending' || j.status === 'processing');
      if (hasActive && !autoRefreshInterval) {
        autoRefreshInterval = setInterval(fetchJobs, 3000);
      } else if (!hasActive && autoRefreshInterval) {
        clearInterval(autoRefreshInterval);
        autoRefreshInterval = null;
      }
    } catch (err) {
      console.error('Failed to fetch jobs:', err);
      updateSystemStatus(false);
    }
  }

  function updateSystemStatus(isOnline) {
    const statusDot = document.querySelector('.status-dot');
    const statusLabel = document.querySelector('.status-label');
    if (!statusDot || !statusLabel) return;
    if (isOnline) {
      statusDot.className = 'status-dot online';
      statusLabel.textContent = 'System Online';
    } else {
      statusDot.className = 'status-dot offline';
      statusLabel.textContent = 'System Offline';
    }
  }

  // ─── Render Stats ──────────────────────────────
  function renderStats() {
    totalJobsEl.textContent = jobs.length;
    completedJobsEl.textContent = jobs.filter((j) => j.status === 'completed').length;
    processingJobsEl.textContent = jobs.filter((j) => j.status === 'pending' || j.status === 'processing').length;
    failedJobsEl.textContent = jobs.filter((j) => j.status === 'failed').length;
  }

  // ─── Render Table ──────────────────────────────
  function renderTable() {
    if (jobs.length === 0) {
      jobsTableBody.innerHTML = `
        <tr class="empty-row">
          <td colspan="6">No jobs found. Upload an image to get started.</td>
        </tr>`;
      return;
    }

    jobsTableBody.innerHTML = jobs.map((job) => {
      const shortId = job.id.substring(0, 8);
      const statusHtml = renderStatusBadge(job.status);
      const checksHtml = renderChecksSummary(job);
      const dateStr = formatDate(job.created_at);

      return `
        <tr>
          <td><span class="job-id" data-id="${job.id}" title="${job.id}">${shortId}...</span></td>
          <td>${escapeHtml(job.original_filename)}</td>
          <td>${statusHtml}</td>
          <td>${checksHtml}</td>
          <td>${dateStr}</td>
          <td><button class="btn-view" data-id="${job.id}">View Details</button></td>
        </tr>`;
    }).join('');

    // Attach event listeners
    jobsTableBody.querySelectorAll('.btn-view').forEach((btn) => {
      btn.addEventListener('click', () => openJobDetail(btn.dataset.id));
    });

    jobsTableBody.querySelectorAll('.job-id').forEach((el) => {
      el.addEventListener('click', () => openJobDetail(el.dataset.id));
    });
  }

  function renderStatusBadge(status) {
    return `<span class="status-badge ${status}"><span class="status-dot-sm"></span>${capitalize(status)}</span>`;
  }

  function renderChecksSummary(job) {
    if (!job.results || !job.results.summary) {
      return '<span style="color: var(--text-muted)">--</span>';
    }
    const { passed, totalChecks } = job.results.summary;
    return `
      <span class="checks-summary">
        <span class="checks-passed">${passed}</span>
        <span class="checks-separator">/</span>
        <span class="checks-total">${totalChecks}</span>
      </span>`;
  }

  // ─── Upload ────────────────────────────────────
  uploadZone.addEventListener('click', () => fileInput.click());

  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('drag-over');
  });

  uploadZone.addEventListener('dragleave', () => {
    uploadZone.classList.remove('drag-over');
  });

  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('drag-over');
    const files = e.dataTransfer.files;
    if (files.length > 0) uploadFile(files[0]);
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files.length > 0) uploadFile(fileInput.files[0]);
  });

  async function uploadFile(file) {
    // Validate client-side
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      showUploadError('Invalid file type. Only JPG, PNG, and WebP are allowed.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showUploadError('File too large. Maximum size is 10MB.');
      return;
    }

    // Show progress
    uploadZone.style.display = 'none';
    uploadProgress.style.display = 'block';
    progressFill.style.width = '30%';
    progressText.textContent = `Uploading ${file.name}...`;

    const formData = new FormData();
    formData.append('image', file);

    try {
      progressFill.style.width = '60%';

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (data.success) {
        progressFill.style.width = '100%';
        progressText.textContent = `Uploaded successfully. Job ID: ${data.jobId.substring(0, 8)}... Processing started.`;

        // Switch to dashboard after a short delay
        setTimeout(() => {
          resetUploadZone();
          switchView('dashboard');
          fetchJobs();
        }, 1500);
      } else {
        showUploadError(data.error || 'Upload failed.');
      }
    } catch (err) {
      showUploadError('Network error. Please try again.');
    }
  }

  function showUploadError(message) {
    uploadZone.style.display = 'none';
    uploadProgress.style.display = 'block';
    progressFill.style.width = '100%';
    progressFill.style.background = 'var(--accent-red)';
    progressText.textContent = message;

    setTimeout(() => {
      resetUploadZone();
    }, 3000);
  }

  function resetUploadZone() {
    uploadZone.style.display = 'flex';
    uploadProgress.style.display = 'none';
    progressFill.style.width = '0%';
    progressFill.style.background = 'var(--accent-blue)';
    progressText.textContent = 'Uploading...';
    fileInput.value = '';
  }

  // ─── Job Detail Modal ─────────────────────────
  function openJobDetail(jobId) {
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return;

    modalBody.innerHTML = renderJobDetail(job);
    modalOverlay.classList.add('active');
  }

  modalClose.addEventListener('click', () => {
    modalOverlay.classList.remove('active');
  });

  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) {
      modalOverlay.classList.remove('active');
    }
  });

  function renderJobDetail(job) {
    let leftHtml = '';
    let rightHtml = '';

    // Left Column: Image preview
    if (job.stored_filename) {
      leftHtml = `
        <div class="detail-section">
          <div class="detail-section-title">Uploaded Vehicle Image</div>
          <div class="detail-image-container">
            <img src="/uploads/${job.stored_filename}" alt="${escapeHtml(job.original_filename)}" class="detail-image" />
          </div>
        </div>`;
    }

    // Right Column: Details and results
    rightHtml += `
      <div class="detail-section">
        <div class="detail-section-title">Job Information</div>
        <div class="detail-meta">
          <div class="meta-item">
            <span class="meta-label">Job ID</span>
            <span class="meta-value mono">${job.id}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">Filename</span>
            <span class="meta-value" title="${escapeHtml(job.original_filename)}">${escapeHtml(job.original_filename)}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">Status</span>
            <span class="meta-value">${renderStatusBadge(job.status)}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">Created</span>
            <span class="meta-value">${formatDate(job.created_at)}</span>
          </div>
        </div>
      </div>`;

    if (job.status === 'failed') {
      rightHtml += `
        <div class="detail-section">
          <div class="detail-section-title">Error</div>
          <div class="error-message">${escapeHtml(job.error_message || 'Unknown error')}</div>
        </div>`;
    } else if (job.status === 'pending' || job.status === 'processing') {
      rightHtml += `
        <div class="detail-section" style="text-align: center; padding: 32px 0;">
          <div class="spinner" style="width: 28px; height: 28px; margin: 0 auto 12px;"></div>
          <p style="color: var(--text-secondary);">Processing in progress. Results will appear here once complete.</p>
        </div>`;
    } else if (job.status === 'completed' && job.results) {
      const { checks, summary } = job.results;

      // Summary bar
      if (summary) {
        rightHtml += `
          <div class="detail-section">
            <div class="detail-section-title">Summary</div>
            <div class="summary-bar">
              <div class="summary-item passed">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                ${summary.passed} Passed
              </div>
              <div class="summary-divider"></div>
              <div class="summary-item failed-count">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                ${summary.failed} Failed
              </div>
              <span class="overall-badge ${summary.overallPassed ? 'pass' : 'fail'}">
                ${summary.overallPassed ? 'All Passed' : 'Issues Found'}
              </span>
            </div>
          </div>`;
      }

      // Individual checks
      if (checks) {
        rightHtml += `
          <div class="detail-section">
            <div class="detail-section-title">Quality Checks</div>
            <div class="checks-grid">`;

        // Blur
        if (checks.blur) {
          const c = checks.blur;
          rightHtml += renderCheckCard('Blur Detection', c.passed, `Score: <span>${c.score}</span> / 10.0${c.issue ? ` — ${c.issue}` : ''}`);
        }

        // Brightness
        if (checks.brightness) {
          const c = checks.brightness;
          rightHtml += renderCheckCard('Brightness', c.passed, `Level: <span>${c.brightness}</span> / 255${c.issue ? ` — ${c.issue}` : ''}`);
        }

        // Dimensions
        if (checks.dimensions) {
          const c = checks.dimensions;
          rightHtml += renderCheckCard('Dimensions', c.passed, `Size: <span>${c.width} x ${c.height}</span>${c.issue ? ` — ${c.issue}` : ''}`);
        }

        // Duplicate
        if (checks.duplicate) {
          const c = checks.duplicate;
          let detail = c.passed ? 'No duplicates found' : `${c.issue}`;
          if (c.matchedJobId) detail += ` (Match: ${c.matchedJobId.substring(0, 8)}...)`;
          rightHtml += renderCheckCard('Duplicate Check', c.passed, detail);
        }

        // AI Analysis
        if (checks.aiAnalysis) {
          const ai = checks.aiAnalysis;

          if (ai.error) {
            rightHtml += `
              <div class="check-item full-width">
                <div class="check-header">
                  <span class="check-name">AI Analysis (Gemini)</span>
                  <span class="check-badge error">Error</span>
                </div>
                <div class="check-detail">${escapeHtml(ai.error)}</div>
              </div>`;
          } else {
            const aiPassed = ['good', 'acceptable'].includes(ai.overallQuality);
            rightHtml += `
              <div class="check-item full-width">
                <div class="check-header">
                  <span class="check-name">AI Analysis (Gemini Vision)</span>
                  <span class="check-badge ${aiPassed ? 'pass' : 'fail'}">${ai.overallQuality || 'N/A'}</span>
                </div>
                <div class="ai-details-grid">
                  ${renderAiDetail('Screenshot', ai.isScreenshot)}
                  ${renderAiDetail('Photo of Photo', ai.isPhotoOfPhoto)}
                  ${renderAiDetail('Tampered', ai.isTampered)}
                  ${renderAiDetailText('Confidence', ai.confidence ? `${(ai.confidence * 100).toFixed(0)}%` : 'N/A')}
                  ${ai.numberPlate ? renderAiDetailText('Number Plate', ai.numberPlate.detected ? (ai.numberPlate.text || 'Detected') : 'Not detected') : ''}
                  ${ai.numberPlate && ai.numberPlate.detected ? renderAiDetail('Valid Indian Format', ai.numberPlate.isValidIndianFormat) : ''}
                </div>
                ${ai.issues && ai.issues.length > 0 ? `
                  <div class="ai-issues">
                    <div class="ai-issues-title">Issues Detected</div>
                    ${ai.issues.map((issue) => `<div class="ai-issue-item">${escapeHtml(issue)}</div>`).join('')}
                  </div>` : ''}
              </div>`;
          }
        }

        rightHtml += `</div></div>`;
      }
    }

    return `
      <div class="modal-grid">
        <div class="modal-left">${leftHtml}</div>
        <div class="modal-right">${rightHtml}</div>
      </div>`;
  }

  function renderCheckCard(name, passed, detailHtml) {
    return `
      <div class="check-item">
        <div class="check-header">
          <span class="check-name">${name}</span>
          <span class="check-badge ${passed ? 'pass' : 'fail'}">${passed ? 'Pass' : 'Fail'}</span>
        </div>
        <div class="check-detail">${detailHtml}</div>
      </div>`;
  }

  function renderAiDetail(label, value) {
    const isTrue = value === true;
    return `
      <div class="ai-detail-item">
        <span class="ai-detail-label">${label}</span>
        <span class="ai-detail-value ${isTrue ? 'yes' : 'no'}">${isTrue ? 'Yes' : 'No'}</span>
      </div>`;
  }

  function renderAiDetailText(label, value) {
    return `
      <div class="ai-detail-item">
        <span class="ai-detail-label">${label}</span>
        <span class="ai-detail-value">${escapeHtml(String(value))}</span>
      </div>`;
  }

  // ─── Helpers ───────────────────────────────────
  function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function formatDate(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  // ─── Events ────────────────────────────────────
  refreshBtn.addEventListener('click', fetchJobs);

  // Keyboard: Escape closes modal
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      modalOverlay.classList.remove('active');
    }
  });

  // ─── Init ──────────────────────────────────────
  fetchJobs();
})();
