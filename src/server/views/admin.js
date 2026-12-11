function switchAdminSubRoute(sub) {
  document.querySelectorAll('.admin-sub-tab').forEach((el) => (el.style.display = 'none'));
  const target = document.getElementById(`admin-tab-${sub}`);
  if (target) target.style.display = 'block';

  document.querySelectorAll('#view-admin .tab-btn').forEach((btn) => btn.classList.remove('active'));
  const activeBtn = Array.from(document.querySelectorAll('#view-admin .tab-btn')).find((b) =>
    b.getAttribute('onclick')?.includes(sub)
  );
  if (activeBtn) activeBtn.classList.add('active');

  if (sub === 'orders') loadOwnerOrders();
  else if (sub === 'returns') loadOrderReturns('admin');
  else if (sub === 'reviews') loadReviewQueue(0);
  else initAdminConsole();
}

function initAdminConsole() {
  if (!state.adminToken) return;
  loadAdminModeration();
  loadAdminCategories();
  loadAdminSellers();
  loadAdminAuditLogs();
  loadAdminTaxProposals();
  loadAdminIntegrations();
  loadAdminIntegrationsHistory();
}

async function loadAdminModeration() {
  if (!state.adminToken) return;
  try {
    const res = await fetch('/api/v1/admin/products/moderation-queue', {
      headers: { Authorization: `Bearer ${state.adminToken}` },
    });
    const json = await res.json();
    const tbody = document.getElementById('admin-moderation-table-body');
    if (json.success && tbody) {
      if (json.data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center">No products pending moderation. All clear.</td></tr>';
      } else {
        tbody.innerHTML = json.data
          .map(
            (p) => `
          <tr>
            <td><strong>${p.product.title}</strong></td>
            <td>${p.sellerStoreName || p.product.sellerId}</td>
            <td>${p.product.categoryId}</td>
            <td>${p.product.fabricMaterial}</td>
            <td><span class="status-pill under_review">${p.product.moderationStatus}</span></td>
            <td>
              <button class="btn btn-gold btn-sm" onclick="adminApproveProduct('${p.product.id}')">Approve</button>
              <button class="btn btn-outline-dark btn-sm" onclick="adminRejectProduct('${p.product.id}')">Reject</button>
            </td>
          </tr>
        `
          )
          .join('');
      }
    }
  } catch (err) {
    console.error('Error loading admin moderation:', err);
  }
}

async function adminApproveProduct(productId) {
  if (!state.adminToken) return;
  try {
    const res = await fetch(`/api/v1/admin/products/${productId}/moderation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.adminToken}`,
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });

    const json = await res.json();
    if (json.success) {
      showToast('Product approved and published to customer catalogue!');
      await loadAllProducts();
      await loadCategories();
      loadAdminModeration();
      loadAdminCategories();
      if (state.currentPath === '/' || state.currentPath === '') {
        renderHeaderSubbar();
        renderMobileQuickCategories();
        renderHomepageNewArrivals();
        renderHomepageCategoryGrids();
      }
    }
  } catch (err) {
    console.error('Approve product error:', err);
  }
}

async function adminRejectProduct(productId) {
  if (!state.adminToken) return;
  try {
    const res = await fetch(`/api/v1/admin/products/${productId}/moderation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.adminToken}`,
      },
      body: JSON.stringify({ status: 'REJECTED', reason: 'Authenticity standards requirement not met' }),
    });

    const json = await res.json();
    if (json.success) {
      showToast('Product rejected.');
      loadAdminModeration();
    }
  } catch (err) {
    console.error('Reject product error:', err);
  }
}

async function loadAdminCategories() {
  const tbody = document.getElementById('admin-categories-table-body');
  if (!tbody) return;

  try {
    const res = await fetch('/api/v1/categories?includeInactive=true');
    const json = await res.json();
    if (json.success) {
      tbody.innerHTML = json.data
        .map(
          (c) => `
        <tr>
          <td><code>${c.id}</code></td>
          <td><strong>${c.name}</strong><br><small style="color: var(--color-ink-muted);">${c.subtitle || ''}</small></td>
          <td>${c.displayOrder}</td>
          <td><span class="badge" style="background: var(--color-surface-warm);">${c.productCount || 0} items</span></td>
          <td>${c.showOnHomepage ? '✓ Yes' : 'No'}</td>
          <td>
            <span class="status-pill ${c.isActive ? 'paid' : 'under_review'}">
              ${c.isActive ? 'Active' : 'Deactivated'}
            </span>
          </td>
          <td>
            <button class="btn btn-outline-dark btn-sm" onclick="openAdminCategoryModal('${c.id}')">Edit</button>
            <button class="btn ${c.isActive ? 'btn-outline-danger' : 'btn-gold'} btn-sm" onclick="toggleAdminCategoryStatus('${c.id}', ${!c.isActive})">
              ${c.isActive ? 'Deactivate' : 'Activate'}
            </button>
          </td>
        </tr>
      `
        )
        .join('');
    }
  } catch (err) {
    console.error('Error loading admin categories:', err);
  }
}

function openAdminCategoryModal(catId) {
  const modal = document.getElementById('modal-admin-category');
  if (!modal) return;

  const form = document.getElementById('admin-category-form');
  if (form) form.reset();

  const titleEl = document.getElementById('modal-category-title');
  const idInput = document.getElementById('cat-form-id');

  if (catId) {
    const category = (state.categories || []).find((c) => c.id === catId);
    if (category) {
      if (titleEl) titleEl.textContent = 'Edit Marketplace Category';
      if (idInput) idInput.value = category.id;
      document.getElementById('cat-name').value = category.name || '';
      document.getElementById('cat-slug').value = category.slug || '';
      document.getElementById('cat-desc').value = category.description || '';
      document.getElementById('cat-subtitle').value = category.subtitle || '';
      document.getElementById('cat-tag').value = category.merchandisingTag || '';
      document.getElementById('cat-order').value = category.displayOrder || 1;
      document.getElementById('cat-image').value = category.image || '';
      document.getElementById('cat-show-home').checked = category.showOnHomepage !== false;
      const subNames = (category.subcategories || []).map((s) => s.name).join(', ');
      document.getElementById('cat-subcategories').value = subNames;
    }
  } else {
    if (titleEl) titleEl.textContent = 'Add Global Category';
    if (idInput) idInput.value = '';
    document.getElementById('cat-order').value = ((state.categories || []).length + 1).toString();
  }

  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');
}

function closeAdminCategoryModal() {
  const modal = document.getElementById('modal-admin-category');
  if (modal) {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
  }
}

async function submitAdminCategory(event) {
  event.preventDefault();
  if (!state.adminToken) {
    await initAdminConsole();
  }

  const existingId = document.getElementById('cat-form-id')?.value;
  const name = document.getElementById('cat-name')?.value.trim();
  const slug = document.getElementById('cat-slug')?.value.trim();
  const description = document.getElementById('cat-desc')?.value.trim();
  const subtitle = document.getElementById('cat-subtitle')?.value.trim();
  const merchandisingTag = document.getElementById('cat-tag')?.value.trim();
  const displayOrder = Number(document.getElementById('cat-order')?.value) || 10;
  const image = document.getElementById('cat-image')?.value.trim() || '/assets/campaigns/campaign-accessories.jpg';
  const showOnHomepage = document.getElementById('cat-show-home')?.checked ?? true;

  const subRaw = document.getElementById('cat-subcategories')?.value.trim();
  const subcategories = subRaw
    ? subRaw.split(',').map((s) => {
        const trimmed = s.trim();
        return {
          id: `sub_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          name: trimmed,
          slug: trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        };
      })
    : [];

  const payload = {
    name,
    slug,
    description,
    subtitle,
    merchandisingTag,
    displayOrder,
    image,
    showOnHomepage,
    subcategories,
  };

  try {
    const url = existingId ? `/api/v1/admin/categories/${existingId}` : '/api/v1/admin/categories';
    const method = existingId ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.adminToken}`,
      },
      body: JSON.stringify(payload),
    });

    const json = await res.json();
    if (json.success) {
      showToast('Category taxonomy updated successfully!');
      closeAdminCategoryModal();
      await loadCategories();
      await loadAllProducts();
      loadAdminCategories();
      if (state.currentPath === '/' || state.currentPath === '') {
        renderHeaderSubbar();
        renderMobileQuickCategories();
        renderCategoryPillars();
        renderHomepageNewArrivals();
        renderHomepageCategoryGrids();
      }
    } else {
      alert(`Error updating category: ${json.error?.message || 'Update failed'}`);
    }
  } catch (err) {
    console.error('Submit category error:', err);
  }
}

async function toggleAdminCategoryStatus(categoryId, newStatus) {
  if (!state.adminToken) {
    await initAdminConsole();
  }
  try {
    const res = await fetch(`/api/v1/admin/categories/${categoryId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.adminToken}`,
      },
      body: JSON.stringify({ isActive: newStatus }),
    });

    const json = await res.json();
    if (json.success) {
      showToast(`Category ${newStatus ? 'activated' : 'deactivated'} in taxonomy.`);
      await loadCategories();
      await loadAllProducts();
      loadAdminCategories();
      if (state.currentPath === '/' || state.currentPath === '') {
        renderHeaderSubbar();
        renderMobileQuickCategories();
        renderCategoryPillars();
        renderHomepageNewArrivals();
        renderHomepageCategoryGrids();
      }
    }
  } catch (err) {
    console.error('Toggle category error:', err);
  }
}

async function loadAdminSellers() {
  if (!state.adminToken) return;
  try {
    const res = await fetch('/api/v1/admin/sellers', {
      headers: { Authorization: `Bearer ${state.adminToken}` },
    });
    const json = await res.json();
    const tbody = document.getElementById('admin-sellers-table-body');
    if (json.success && tbody) {
      tbody.innerHTML = json.data
        .map(
          (s) => `
        <tr>
          <td><strong>${escapeHtml(s.storeName)}</strong></td>
          <td><code>${escapeHtml(s.userId.substring(0, 8))}</code></td>
          <td><span class="status-pill paid">${s.verificationStatus}</span></td>
          <td>${s.requestedStoreDomain ? `<small>DNS request: ${escapeHtml(s.requestedStoreDomain)}</small>` : ''}
            ${s.verificationStatus === 'SUBMITTED' ? `<form class="seller-verification-form" data-review-seller="${escapeHtml(s.id)}">
              <label><span class="sr-only">Decision for ${escapeHtml(s.storeName)}</span>
                <select name="status" required><option value="">Decision</option><option>APPROVED</option><option>REJECTED</option></select></label>
              <input name="reason" aria-label="Decision reason" placeholder="Reason" required maxlength="300">
              <button type="submit" class="btn btn-outline-dark btn-sm">Save</button>
            </form>` : ''}</td>
        </tr>
      `
        )
        .join('');
    }
  } catch (err) {
    console.error('Error loading admin sellers:', err);
  }
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('[data-review-seller]')) return;
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const response = await fetch('/api/v1/admin/sellers/' + encodeURIComponent(form.dataset.reviewSeller) + '/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + state.adminToken },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || 'Could not save seller decision.');
    showToast('Seller decision saved.');
    await loadAdminSellers();
  } catch (error) { showToast(error.message || 'Could not save seller decision.'); }
  finally { button.disabled = false; }
});

async function loadAdminAuditLogs() {
  if (!state.adminToken) return;
  try {
    const res = await fetch('/api/v1/admin/audit-logs', {
      headers: { Authorization: `Bearer ${state.adminToken}` },
    });
    const json = await res.json();
    const tbody = document.getElementById('admin-audit-table-body');
    if (json.success && tbody) {
      tbody.innerHTML = json.data
        .slice(0, 10)
        .map(
          (log) => `
        <tr>
          <td><code>${log.id.substring(0, 8)}</code></td>
          <td>${log.action}</td>
          <td>${log.actorRole}</td>
          <td>${log.targetType || '-'}</td>
          <td>${new Date(log.timestamp).toLocaleTimeString()}</td>
        </tr>
      `
        )
        .join('');
    }
  } catch (err) {
    console.error('Error loading audit logs:', err);
  }
}

async function loadAdminTaxProposals() {
  if (!state.adminToken) return;
  try {
    const res = await fetch('/api/v1/admin/tax/proposals', {
      headers: { Authorization: `Bearer ${state.adminToken}` },
    });
    const json = await res.json();
    const tbody = document.getElementById('admin-tax-table-body');
    if (json.success && tbody) {
      if (json.data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center">No tax proposals in queue. All active products verified.</td></tr>';
      } else {
        tbody.innerHTML = json.data
          .map(
            (item) => `
          <tr>
            <td><strong>${item.product.title}</strong></td>
            <td>${item.seller?.storeName || item.product.sellerId}</td>
            <td><code>${item.product.proposedHsn || item.product.approvedTaxConfig?.hsnCode || 'N/A'}</code></td>
            <td><strong>${typeof item.product.proposedGstRate === 'number' ? (item.product.proposedGstRate * 100) + '%' : (item.product.approvedTaxConfig ? (item.product.approvedTaxConfig.approvedGstRate * 100) + '%' : '5%')}</strong></td>
            <td><span style="font-size: 0.8rem; color: #555;">${item.product.taxClassificationNotes || 'Artisanal handloom garment'}</span></td>
            <td><span class="status-pill ${item.product.taxVerificationStatus === 'APPROVED' ? 'paid' : item.product.taxVerificationStatus === 'REJECTED' ? 'cancelled' : 'under_review'}">${item.product.taxVerificationStatus || 'PENDING_REVIEW'}</span></td>
            <td>
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                <button class="btn btn-gold btn-sm" onclick="adminDecideTax('${item.product.id}', 'APPROVED', ${item.product.proposedGstRate ?? 0.05})">Approve</button>
                <button class="btn btn-outline-dark btn-sm" onclick="adminDecideTax('${item.product.id}', 'CHANGES_REQUESTED')">Req. Changes</button>
                <button class="btn btn-outline-dark btn-sm" onclick="adminDecideTax('${item.product.id}', 'REJECTED')">Reject</button>
              </div>
            </td>
          </tr>
        `
          )
          .join('');
      }
    }
  } catch (err) {
    console.error('Error loading tax proposals:', err);
  }
}

async function adminDecideTax(productId, status, approvedGstRate) {
  if (!state.adminToken) return;
  const reason = status === 'REJECTED' ? prompt('Enter reason for tax rejection:', 'Statutory classification non-compliant') : undefined;
  if (status === 'REJECTED' && !reason) return;

  try {
    const res = await fetch(`/api/v1/admin/tax/products/${productId}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.adminToken}`,
      },
      body: JSON.stringify({
        status,
        approvedGstRate: status === 'APPROVED' ? (approvedGstRate ?? 0.05) : undefined,
        reason,
        reviewNotes: 'Verified against platform handloom schedule',
      }),
    });
    const json = await res.json();
    if (json.success) {
      showToast(`Tax status updated to ${status}`);
      loadAdminTaxProposals();
      loadAdminModeration();
    } else {
      alert(`Error updating tax status: ${json.error?.message || 'Action failed'}`);
    }
  } catch (err) {
    console.error('Tax decision error:', err);
    alert('Failed to record tax decision.');
  }
}

// --------------------------------------------------------------------------
// ADMIN API & INTEGRATIONS CONTROL CENTER (SETTINGS -> API & INTEGRATIONS)
// --------------------------------------------------------------------------
async function loadAdminIntegrations() {
  if (!state.adminToken) return;
  try {
    const res = await fetch('/api/v1/admin/integrations', {
      headers: { Authorization: `Bearer ${state.adminToken}` },
    });
    const json = await res.json();
    if (json.success && json.data) {
      const { activePaymentProvider, integrations } = json.data;
      const paytm = integrations.find((i) => i.id === 'paytm');

      if (paytm) {
        const midInput = document.getElementById('cfg-paytm-mid');
        if (midInput) midInput.value = paytm.settings.merchantId || '';

        const envSelect = document.getElementById('cfg-paytm-env');
        if (envSelect) envSelect.value = paytm.environment || 'staging';

        const websiteInput = document.getElementById('cfg-paytm-website');
        if (websiteInput) websiteInput.value = paytm.settings.website || 'WEBSTAGING';

        const channelInput = document.getElementById('cfg-paytm-channel');
        if (channelInput) channelInput.value = paytm.settings.channelId || 'WEB';

        const statEnv = document.getElementById('stat-env-mode');
        if (statEnv) {
          statEnv.textContent = paytm.environment === 'production' ? 'Production (Live)' : 'Staging / Sandbox';
        }

        const diagStatus = document.getElementById('paytm-diag-status');
        if (diagStatus) {
          diagStatus.textContent = paytm.lastDiagnosticMessage || 'Ready for connection testing';
        }

        const diagTime = document.getElementById('paytm-diag-time');
        if (diagTime && paytm.lastTestedAt) {
          diagTime.textContent = `Last tested: ${new Date(paytm.lastTestedAt).toLocaleTimeString()}`;
        }
      }
    }
  } catch (err) {
    console.error('Error loading integrations:', err);
  }
}

async function savePaytmConfig(event) {
  event.preventDefault();
  if (!state.adminToken) return;

  const merchantId = document.getElementById('cfg-paytm-mid')?.value.trim();
  const environment = document.getElementById('cfg-paytm-env')?.value;
  const website = document.getElementById('cfg-paytm-website')?.value.trim();
  const channelId = document.getElementById('cfg-paytm-channel')?.value.trim();

  try {
    const res = await fetch('/api/v1/admin/integrations/paytm/config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.adminToken}`,
      },
      body: JSON.stringify({
        merchantId,
        environment,
        website,
        channelId,
        isActive: true,
      }),
    });

    const json = await res.json();
    if (json.success) {
      showToast('Paytm Gateway configuration saved successfully.');
      loadAdminIntegrations();
      loadAdminIntegrationsHistory();
    } else {
      alert(`Failed to save configuration: ${json.error?.message || 'Error occurred'}`);
    }
  } catch (err) {
    console.error('Save Paytm config error:', err);
    alert('An unexpected error occurred while saving Paytm settings.');
  }
}

async function runPaytmConnectionTest() {
  if (!state.adminToken) return;
  const diagStatus = document.getElementById('paytm-diag-status');
  const diagTime = document.getElementById('paytm-diag-time');
  if (diagStatus) diagStatus.textContent = 'Testing connection with Paytm endpoint...';

  try {
    const res = await fetch('/api/v1/admin/integrations/paytm/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.adminToken}`,
      },
    });

    const json = await res.json();
    if (json.success && json.data) {
      const data = json.data;
      if (diagStatus) {
        diagStatus.innerHTML = `<strong>${data.status}</strong>: ${data.diagnosticMessage}`;
        diagStatus.style.color = data.success ? '#047857' : '#B45309';
      }
      if (diagTime) {
        diagTime.textContent = `Tested at ${new Date(data.testedAt).toLocaleTimeString()}`;
      }
      showToast(`Paytm Connection Test: ${data.status}`);
      loadAdminIntegrationsHistory();
    } else {
      if (diagStatus) {
        diagStatus.textContent = `Error: ${json.error?.message || 'Connection test failed'}`;
        diagStatus.style.color = '#B91C1C';
      }
    }
  } catch (err) {
    console.error('Connection test error:', err);
    if (diagStatus) diagStatus.textContent = 'Network error while executing backend connection test.';
  }
}

function openCredentialModal(integrationId, title) {
  const modal = document.getElementById('modal-admin-credential-replace');
  if (!modal) return;

  const idInput = document.getElementById('cred-integration-id');
  if (idInput) idInput.value = integrationId;

  const titleEl = document.getElementById('modal-credential-title');
  if (titleEl) titleEl.textContent = `Replace ${title || 'Credential Secret'}`;

  const secretInput = document.getElementById('cred-new-secret');
  if (secretInput) secretInput.value = '';

  const confirmInput = document.getElementById('cred-confirm-secret');
  if (confirmInput) confirmInput.value = '';

  modal.style.display = 'flex';
  modal.classList.add('active');
  modal.setAttribute('aria-hidden', 'false');
}

function closeCredentialModal() {
  const modal = document.getElementById('modal-admin-credential-replace');
  if (modal) {
    modal.style.display = 'none';
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    const secretInput = document.getElementById('cred-new-secret');
    if (secretInput) secretInput.value = '';
    const confirmInput = document.getElementById('cred-confirm-secret');
    if (confirmInput) confirmInput.value = '';
  }
}

async function submitCredentialReplacement(event) {
  event.preventDefault();
  if (!state.adminToken) return;

  const integrationId = document.getElementById('cred-integration-id')?.value;
  const newSecret = document.getElementById('cred-new-secret')?.value;
  const confirmSecret = document.getElementById('cred-confirm-secret')?.value;

  if (!newSecret || newSecret.length < 8) {
    alert('Merchant Key must be at least 8 characters long.');
    return;
  }

  if (newSecret !== confirmSecret) {
    alert('Secret confirmation does not match. Please re-enter carefully.');
    return;
  }

  try {
    const res = await fetch(`/api/v1/admin/integrations/${integrationId}/credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.adminToken}`,
      },
      body: JSON.stringify({ merchantKey: newSecret }),
    });

    const json = await res.json();
    if (json.success) {
      showToast('Merchant credentials securely encrypted and stored.');
      closeCredentialModal();
      loadAdminIntegrations();
      loadAdminIntegrationsHistory();
    } else {
      alert(`Failed to replace credentials: ${json.error?.message || 'Error occurred'}`);
    }
  } catch (err) {
    console.error('Credential replacement error:', err);
    alert('An unexpected error occurred while replacing credentials.');
  }
}

async function loadAdminIntegrationsHistory() {
  if (!state.adminToken) return;
  try {
    const res = await fetch('/api/v1/admin/integrations/history', {
      headers: { Authorization: `Bearer ${state.adminToken}` },
    });
    const json = await res.json();
    const tbody = document.getElementById('admin-integrations-history-tbody');
    if (json.success && tbody) {
      if (json.data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center">No integration configuration events recorded yet.</td></tr>';
      } else {
        tbody.innerHTML = json.data
          .slice(0, 15)
          .map(
            (log) => `
          <tr>
            <td><code>${new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</code></td>
            <td><span class="badge" style="background: var(--color-surface-warm);">${log.action}</span></td>
            <td><strong>${log.integrationId.toUpperCase()}</strong></td>
            <td><code>${log.adminUserId}</code></td>
            <td><span style="font-size: 0.78rem; color: #555;">${(log.changedFields || []).join(', ') || 'N/A'}</span></td>
            <td><span style="font-size: 0.78rem;">${log.notes || log.testStatus || 'Success'}</span></td>
          </tr>
        `
          )
          .join('');
      }
    }
  } catch (err) {
    console.error('Error loading integration history:', err);
  }
}


let reviewQueueRequest = 0;
let reviewQueueOffset = 0;
let reviewQueueStep = 20;
async function loadReviewQueue(offset = 0, confirmation = '') {
  const requestId = ++reviewQueueRequest;
  const filter = reviewById('review-queue-filter');
  const records = reviewById('owner-review-rows');
  const status = reviewById('owner-review-status');
  const pagination = reviewById('review-queue-pagination');
  const token = state.adminToken;
  if (!token) return;
  records.replaceChildren();
  pagination.hidden = true;
  status.textContent = 'Loading reviews…';
  try {
    const params = new URLSearchParams({ status: filter.value, offset: String(offset) });
    const response = await fetch('/api/v1/admin/reviews?' + params, { headers: { Authorization: `Bearer ${token}` } });
    const result = await response.json();
    if (requestId !== reviewQueueRequest || token !== state.adminToken) return;
    if (!response.ok) throw new Error(result.error?.message || 'The review queue is unavailable.');
    reviewQueueOffset = offset;
    if (result.hasMore) reviewQueueStep = result.data.length;
    records.innerHTML = result.data.map(review => {
      const button = (decision, label, style) => `<button type="button" class="btn btn-sm ${style}" data-review-id="${escapeHtml(review.id)}" data-review-decision="${decision}">${label}</button>`;
      const actions = filter.value === 'PENDING' ? button('APPROVED', 'Publish', 'btn-gold') + button('REJECTED', 'Decline', 'btn-outline-dark')
        : filter.value === 'APPROVED' ? button('REJECTED', 'Remove from product page', 'btn-outline-dark') : '';
      return reviewCard(review, actions ? `<div class="review-queue-actions">${actions}</div>` : '');
    }).join('');
    status.textContent = confirmation || (result.data.length ? '' : 'No reviews in this queue.');
    pagination.hidden = !offset && !result.hasMore;
    reviewById('review-queue-prev').disabled = offset === 0;
    reviewById('review-queue-next').disabled = !result.hasMore;
  } catch (error) {
    if (requestId === reviewQueueRequest) status.textContent = error.message;
  }
}

function initOwnerReviewView() {
  reviewById('review-queue-filter').addEventListener('change', () => loadReviewQueue());
reviewById('review-queue-prev').addEventListener('click', () => loadReviewQueue(Math.max(0, reviewQueueOffset - reviewQueueStep)));
reviewById('review-queue-next').addEventListener('click', () => loadReviewQueue(reviewQueueOffset + reviewQueueStep));
reviewById('owner-review-rows').addEventListener('click', async event => {
  const button = event.target.closest('[data-review-decision]');
  if (!button || !state.adminToken) return;
  const status = reviewById('owner-review-status');
  const { reviewId, reviewDecision } = button.dataset;
  const queue = reviewById('review-queue-filter').value;
  for (const control of button.closest('.review-entry').querySelectorAll('button')) control.disabled = true;
  try {
    const response = await fetch(`/api/v1/admin/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${state.adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: reviewDecision }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || 'The review could not be updated.');
    await loadReviewQueue(0, reviewDecision === 'APPROVED' ? 'Review published.' : queue === 'APPROVED' ? 'Review removed.' : 'Review declined.');
  } catch (error) {
    status.textContent = error.message;
    for (const control of button.closest('.review-entry').querySelectorAll('button')) control.disabled = false;
  }
});

}

async function loadOwnerOrders() {
  const body = document.getElementById('owner-order-rows');
  body.replaceChildren();
  try {
    const response = await fetch('/api/v1/admin/orders', {headers: {Authorization: 'Bearer ' + state.adminToken}});
    if (!response.ok) throw new Error();
    const { data } = await response.json();
    for (const order of data) {
      const row = body.insertRow();
      for (const value of [order.orderNumber, order.storeSellerId ? 'Storefront' : 'Marketplace', order.packages.map(p => p.seller).join(', '),
        order.packages.map(p => p.status).join(', '), formatPrice(order.totalAmount)]) {
        row.insertCell().textContent = value;
      }
    }
    if (!data.length) body.insertRow().insertCell().textContent = 'No orders yet.';
  } catch {
    body.insertRow().insertCell().textContent = 'Unable to load orders.';
  }
}



function initOwnerModeView() {
  document.getElementById('ikio-mode-open')?.addEventListener('click', async () => {
  const dialog = document.getElementById('ikio-mode-dialog');
  const options = document.getElementById('ikio-mode-options');
  options.textContent = 'Checking environment connections…';
  dialog.showModal();
  try {
    const response = await fetch('/api/v1/admin/environments', {
      headers: { Authorization: 'Bearer ' + state.adminToken },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Unable to load your environment choices.');
    const runtime = await response.json();
    options.replaceChildren();
    for (const [mode, title, description] of [
      ['demo', 'Demo', 'Sample data and simulated checkout only.'],
      ['live', 'Live', 'Real catalog and accounts. Live checkout is not yet activated.'],
    ]) {
      const card = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = title;
      const details = document.createElement('p');
      details.textContent = description;
      card.append(heading, details);
      if (runtime.mode === mode) {
        const active = document.createElement('strong');
        active.textContent = 'Current environment';
        card.append(active);
      } else if (runtime.links?.[mode]) {
        const link = document.createElement('a');
        link.href = runtime.links[mode];
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'btn btn-outline-gold';
        link.textContent = 'Open ' + title;
        card.append(link);
      } else {
        const blocked = document.createElement('span');
        blocked.textContent = 'Not connected';
        card.append(blocked);
      }
      options.append(card);
    }
  } catch (error) {
    options.textContent = error.message || 'Unable to load environment choices.';
  }
});
}

