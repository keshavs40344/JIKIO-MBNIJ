const adminSectionLoaders = {
  moderation: () => loadAdminModeration(),
  orders: () => loadOwnerOrders(),
  returns: () => loadOrderReturns('admin'),
  reviews: () => Promise.all([setupBuyerChecks(),loadReviewQueue(0),loadInquiryQueue(),loadVideoQueue()]),
  categories: () => loadAdminCategories(),
  sellers: () => loadAdminSellers(),
  audit: () => loadAdminAuditLogs(),
  tax: () => loadAdminTaxProposals(),
  integrations: () => Promise.all([loadAdminIntegrations(), loadAdminIntegrationsHistory()]),
};
let adminCategoryRecords = [];
function switchAdminSubRoute(sub) {
  if (!Object.hasOwn(adminSectionLoaders,sub)) sub='moderation';
  document.querySelectorAll('.admin-sub-tab').forEach(el=>{el.style.display='none'});
  const target=document.getElementById('admin-tab-'+sub);
  if(target) target.style.display='block';
  document.querySelectorAll('#view-admin .tab-btn').forEach(btn=>{
    const active=btn.dataset.adminTab===sub;
    btn.classList.toggle('active',active);
    btn.setAttribute('aria-pressed',String(active));
  });
  if(state.adminToken) adminSectionLoaders[sub]();
}
function initAdminConsole() {
  if(state.adminToken) switchAdminSubRoute('moderation');
}

let moderationVersion = 0;
async function loadAdminModeration() {
  const token = state.adminToken, version = ++moderationVersion;
  if (!state.adminToken) return;
  try {
    const res = await fetch('/api/v1/admin/products/moderation-queue', {
      headers: { Authorization: `Bearer ${state.adminToken}` },
    });
    const json = await res.json();
    const tbody = document.getElementById('admin-moderation-table-body');
    if (token !== state.adminToken || version !== moderationVersion) return;
    if (!res.ok || !json.success) throw new Error('Moderation queue unavailable');
    if (tbody) {
      if (json.data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center">No products pending moderation. All clear.</td></tr>';
      } else {
        tbody.innerHTML = json.data
          .map(
            (p) => `
          <tr>
            <td><strong>${escapeHtml(p.product.title)}</strong></td>
            <td>${escapeHtml(p.sellerStoreName || p.product.sellerId)}</td>
            <td>${escapeHtml(p.product.categoryId)}</td>
            <td>${escapeHtml(p.product.fabricMaterial)}</td>
            <td><span class="status-pill under_review">${escapeHtml(p.product.moderationStatus)}</span></td>
            <td>
              <button class="btn btn-gold btn-sm" data-admin-action="approve-product" data-record-id="${escapeHtml(p.product.id)}">Approve</button>
              <button class="btn btn-outline-dark btn-sm" data-admin-action="reject-product" data-record-id="${escapeHtml(p.product.id)}">Reject</button>
            </td>
          </tr>
        `
          )
          .join('');
      }
      mountWorklist(tbody, 'Search products, sellers or fabric');
    }
  } catch (err) {
    if (token !== state.adminToken || version !== moderationVersion) return;
    const body = document.getElementById('admin-moderation-table-body');
    if (body) {
      document.getElementById(body.id + '-filters')?.remove();
      body.innerHTML = '<tr><td colspan="6">Moderation queue unavailable. <button type="button" onclick="loadAdminModeration()">Retry</button></td></tr>';
    }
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
      adminCategoryRecords = json.data;
      tbody.innerHTML = json.data
        .map(
          (c) => `
        <tr>
          <td><code>${escapeHtml(c.id)}</code></td>
          <td><strong>${escapeHtml(c.name)}</strong><br><small style="color: var(--color-ink-muted);">${escapeHtml(c.subtitle || '')}</small></td>
          <td>${c.displayOrder}</td>
          <td><span class="badge" style="background: var(--color-surface-warm);">${c.productCount || 0} items</span></td>
          <td>${c.showOnHomepage ? '✓ Yes' : 'No'}</td>
          <td>
            <span class="status-pill ${c.isActive ? 'paid' : 'under_review'}">
              ${c.isActive ? 'Active' : 'Deactivated'}
            </span>
          </td>
          <td>
            <button class="btn btn-outline-dark btn-sm" data-admin-action="edit-category" data-record-id="${escapeHtml(c.id)}">Edit</button>
            <button class="btn ${c.isActive ? 'btn-outline-danger' : 'btn-gold'} btn-sm" data-admin-action="category-status" data-record-id="${escapeHtml(c.id)}" data-active="${!c.isActive}">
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
    const category = adminCategoryRecords.find((c) => c.id === catId);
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
    document.getElementById('cat-order').value = (adminCategoryRecords.length + 1).toString();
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
          <td><span class="status-pill paid">${escapeHtml(s.verificationStatus)}</span></td>
          <td><button type="button" class="btn btn-outline-dark btn-sm" data-admin-action="seller-documents" data-record-id="${escapeHtml(s.id)}">Documents</button> ${s.requestedStoreDomain ? `<small>DNS request: ${escapeHtml(s.requestedStoreDomain)}</small>` : ''}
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
    const params = new URLSearchParams({limit:'50'});
    const actor = document.getElementById('admin-audit-actor')?.value.trim();
    const action = document.getElementById('admin-audit-action')?.value.trim();
    if(actor) params.set('actorId',actor); if(action) params.set('action',action);
    const res = await fetch('/api/v1/admin/audit-logs?' + params, {
      headers: { Authorization: `Bearer ${state.adminToken}` },
    });
    const json = await res.json();
    const tbody = document.getElementById('admin-audit-table-body');
    if (json.success && tbody) {
      tbody.innerHTML = json.data
        .map(
          (log) => `
        <tr>
          <td><code>${escapeHtml(log.id.substring(0, 8))}</code></td>
          <td>${escapeHtml(log.action)}</td>
          <td>${escapeHtml(log.actorRole)}</td>
          <td>${escapeHtml(log.targetType || '-')}</td>
          <td>${escapeHtml(new Date(log.createdAt).toLocaleString())}</td>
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
            <td><strong>${escapeHtml(item.product.title)}</strong></td>
            <td>${escapeHtml(item.seller?.storeName || item.product.sellerId)}</td>
            <td><code>${escapeHtml(item.product.proposedHsn || item.product.approvedTaxConfig?.hsnCode || 'Not specified')}</code></td>
            <td><strong>${typeof item.product.proposedGstRate === 'number' ? (item.product.proposedGstRate * 100) + '%' : (item.product.approvedTaxConfig ? (item.product.approvedTaxConfig.approvedGstRate * 100) + '%' : '5%')}</strong></td>
            <td><span style="font-size: 0.8rem; color: #555;">${escapeHtml(item.product.taxClassificationNotes || 'Not specified')}</span></td>
            <td><span class="status-pill ${item.product.taxVerificationStatus === 'APPROVED' ? 'paid' : item.product.taxVerificationStatus === 'REJECTED' ? 'cancelled' : 'under_review'}">${escapeHtml(item.product.taxVerificationStatus || 'Not specified')}</span></td>
            <td>
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                <button class="btn btn-gold btn-sm" data-admin-action="tax-approved" data-record-id="${escapeHtml(item.product.id)}" data-rate="${Number(item.product.proposedGstRate ?? 0.05)}">Approve</button>
                <button class="btn btn-outline-dark btn-sm" data-admin-action="tax-changes" data-record-id="${escapeHtml(item.product.id)}">Req. Changes</button>
                <button class="btn btn-outline-dark btn-sm" data-admin-action="tax-rejected" data-record-id="${escapeHtml(item.product.id)}">Reject</button>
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
        diagStatus.innerHTML = `<strong>${escapeHtml(data.status)}</strong>: ${escapeHtml(data.diagnosticMessage)}`;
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
            <td><span class="badge" style="background: var(--color-surface-warm);">${escapeHtml(log.action)}</span></td>
            <td><strong>${escapeHtml(log.integrationId.toUpperCase())}</strong></td>
            <td><code>${escapeHtml(log.adminUserId)}</code></td>
            <td><span style="font-size: 0.78rem; color: #555;">${escapeHtml((log.changedFields || []).join(', ') || 'N/A')}</span></td>
            <td><span style="font-size: 0.78rem;">${escapeHtml(log.notes || log.testStatus || 'Not specified')}</span></td>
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

let ownerOrderVersion = 0;
async function loadOwnerOrders() {
  const token = state.adminToken, version = ++ownerOrderVersion;
  const body = document.getElementById('owner-order-rows');
  body.replaceChildren();
  try {
    const response = await fetch('/api/v1/admin/orders', {headers: {Authorization: 'Bearer ' + state.adminToken}});
    if (!response.ok) throw new Error();
    const { data } = await response.json();
    if (token !== state.adminToken || version !== ownerOrderVersion) return;
    for (const order of data) {
      const row = body.insertRow();
      for (const value of [order.orderNumber, order.storeSellerId ? 'Storefront' : 'Marketplace', order.packages.map(p => p.seller).join(', '),
        order.packages.map(p => p.status).join(', '), formatPrice(order.totalAmount)]) {
        row.insertCell().textContent = value;
      }
    }
    mountWorklist(body, 'Search orders, sellers or status');
    if (!data.length) body.insertRow().insertCell().textContent = 'No orders yet.';
  } catch {
    if (token !== state.adminToken || version !== ownerOrderVersion) return;
    document.getElementById(body.id + '-filters')?.remove();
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


let ownerDocumentsEpoch=0;
async function inspectSellerDocuments(sellerId) {
  const panel=document.getElementById('owner-seller-documents');
  const epoch=++ownerDocumentsEpoch, token=state.adminToken;
  if(!panel||!token)return;
  panel.hidden=false; panel.textContent='Loading verification documents…';
  try{
    const res=await fetch('/api/v1/admin/sellers/'+encodeURIComponent(sellerId)+'/documents',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    const result=await res.json();
    if(epoch!==ownerDocumentsEpoch||token!==state.adminToken)return;
    if(!res.ok||!result.success)throw new Error(result.error?.message||'Documents unavailable.');
    panel.replaceChildren();
    const title=document.createElement('h3'); title.textContent='Submitted verification documents'; panel.append(title);
    if(!result.data.length){const p=document.createElement('p');p.textContent='No documents submitted.';panel.append(p);return;}
    const list=document.createElement('ul');
    for(const doc of result.data){
      const row=document.createElement('li'),label=document.createElement('span'),btn=document.createElement('button');
      label.textContent=doc.documentType+' — '+doc.originalFileName+' · '+doc.verificationStatus+' ';
      btn.type='button';btn.className='btn btn-outline-dark btn-sm';btn.textContent='Download';
      btn.addEventListener('click',async()=>{
        btn.disabled=true;
        try{
          const response=await fetch('/api/v1/seller/documents/'+encodeURIComponent(doc.documentId)+'/download',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
          if(!response.ok)throw new Error('Download unavailable.');
          const blob=await response.blob();if(token!==state.adminToken)return;
          const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=doc.originalFileName;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        }catch(err){showToast(err.message)}finally{btn.disabled=false}
      });
      row.append(label,btn);list.append(row);
    }
    panel.append(list);
  }catch(err){if(epoch===ownerDocumentsEpoch&&token===state.adminToken)panel.textContent=err.message;}
}
document.addEventListener('click',async event=>{
  const btn=event.target.closest?.('[data-admin-action]');
  if(!btn||!state.adminToken)return;
  const id=btn.dataset.recordId;
  const actions={
    'approve-product':()=>adminApproveProduct(id),'reject-product':()=>adminRejectProduct(id),
    'edit-category':()=>openAdminCategoryModal(id),'category-status':()=>toggleAdminCategoryStatus(id,btn.dataset.active==='true'),
    'tax-approved':()=>adminDecideTax(id,'APPROVED',Number(btn.dataset.rate)),
    'tax-changes':()=>adminDecideTax(id,'CHANGES_REQUESTED'),'tax-rejected':()=>adminDecideTax(id,'REJECTED'),
    'seller-documents':()=>inspectSellerDocuments(id),
  };
  if(!Object.hasOwn(actions,btn.dataset.adminAction))return;
  btn.disabled=true;try{await actions[btn.dataset.adminAction]();}finally{btn.disabled=false}
});

let inquiryRevision=0;
async function loadInquiryQueue(offset=0){
  const token=state.adminToken,revision=++inquiryRevision;
  const queue=reviewById('inquiry-rows'),status=reviewById('inquiry-message');
  const filter=reviewById('inquiry-filter').value;
  const current=()=>token===state.adminToken&&revision===inquiryRevision&&queue.isConnected;
  queue.replaceChildren();
  status.textContent='Loading…';
  try{
    const result=await inquiryFetch('/api/v1/admin/inquiries?status='+filter+'&offset='+offset,'GET',undefined,token);
    if(!current())return;
    status.textContent=result.data.length?'':'No matching requests.';
    for(const row of result.data){
      const card=document.createElement('article');
      card.className='review-form';
      const title=document.createElement('h3'),note=document.createElement('p');
      title.textContent=row.title;
      note.textContent=row.productId ? row.message : 'Account ID '+row.buyerId+'. Review only. No data is erased here.';
      card.append(title,note);
      const decide=async payload=>{
        if(!current())return;
        try {
          await inquiryFetch('/api/v1/admin/inquiries/'+encodeURIComponent(row.id),'PATCH',payload,token);
          if(current())await loadInquiryQueue(offset);
        }catch(e){if(current())status.textContent=e.message;}
      };
      if(filter==='OPEN'&&row.productId){
        const fields=['Public question without personal details','Public answer'].map(text=>{
          const field=document.createElement('textarea');
          field.maxLength=500;field.placeholder=text;field.setAttribute('aria-label',text);
          card.append(field);return field;
        });
        inquiryButton(card,'Publish edited Q&A',()=>decide({status:'PUBLISHED',publicQuestion:fields[0].value,answer:fields[1].value}));
      }else if(filter==='OPEN'){
        inquiryButton(card,'Mark under review',()=>decide({status:'REVIEWING'}));
      }else if(filter==='REVIEWING'&&row.erasureCleared===false){
        inquiryButton(card,'Allow buyer to confirm deletion',()=>{
          if(confirm('Confirm review is complete? Only eligible accounts without orders can be deleted by the buyer.'))return decide({status:'CLEAR_ERASURE'});
        });
      }else if(filter==='REVIEWING'&&row.erasureCleared){
        note.textContent+=' Awaiting buyer confirmation.';
      }else if(filter==='PUBLISHED'){
        const published=document.createElement('p');
        published.textContent=row.publicQuestion+' — '+row.answer;card.append(published);
      }
      inquiryButton(card,filter==='PUBLISHED'?'Unpublish':'Decline',()=>decide({status:'DECLINED'}));
      queue.append(card);
    }
    inquiryPages(queue,offset,result.hasMore,loadInquiryQueue);
  }catch(e){if(current())status.textContent=e.message;}
}

let videoQueueRequest=0;
async function loadVideoQueue(offset=0){
  const token=state.adminToken,request=++videoQueueRequest;
  const rows=reviewById('video-rows'),message=reviewById('video-message');
  const filter=reviewById('video-filter').value;
  const current=()=>token===state.adminToken&&request===videoQueueRequest&&rows.isConnected;
  rows.replaceChildren();
  message.textContent='Loading videos…';
  try{
    const result=await inquiryFetch('/api/v1/admin/product-videos?status='+filter+'&offset='+offset,'GET',undefined,token);
    if(!current())return;
    if(offset&&!result.data.length)return loadVideoQueue(Math.max(0,offset-20));
    message.textContent=result.data.length?'Review the linked video before publishing.':'No videos in this queue.';
    for(const row of result.data){
      const card=document.createElement('article'),title=document.createElement('h4'),link=document.createElement('a');
      card.className='review-form';
      title.textContent=row.title+' · '+row.sellerId;
      link.textContent='Review on YouTube · '+row.videoId;
      link.href='https://www.youtube.com/watch?v='+encodeURIComponent(row.videoId);
      link.target='_blank';link.rel='noopener noreferrer';
      card.append(title,link);
      const decide=async decision=>{
        if(!current())return;
        try{
          await inquiryFetch('/api/v1/admin/product-videos/'+encodeURIComponent(row.productId),'PATCH',
            {decision,revision:row.revision},token);
          if(current())await loadVideoQueue(offset);
        }catch{if(current())message.textContent='Decision unconfirmed. Refresh this queue before retrying.';}
      };
      if(filter==='PENDING')inquiryButton(card,'Approve video',()=>decide('APPROVED'));
      inquiryButton(card,filter==='PENDING'?'Decline':'Unpublish',()=>decide('DECLINED'));
      rows.append(card);
    }
    inquiryPages(rows,offset,result.hasMore,loadVideoQueue);
  }catch{if(current())message.textContent='Video queue unavailable.';}
}

// Exercise the same public catalogue and ranking as the shopper, with a known target.
let buyerCheckSession=0;
function setupBuyerChecks(){
  const session=++buyerCheckSession;
  const root=document.getElementById('buyer-checks');
  if(!root)return;
  const get=name=>root.querySelector('#check-'+name);
  const load=get('load'),picker=get('sku'),fields=get('fields'),dimension=get('dimension');
  const cm=get('cm'),photo=get('photo'),status=get('status'),listing=get('listing');
  const token=state.adminToken,epoch=routeEpoch;
  let products=[],options=[],generation=0;
  const current=version=>session===buyerCheckSession&&version===generation&&root.isConnected&&token===state.adminToken&&
    epoch===routeEpoch&&root.closest('.admin-sub-tab').style.display!=='none';
  const counts={matched:0,missed:0,ambiguous:0,unavailable:0};
  const seen=new Set();
  function clearListing(){
    generation++;
    fields.disabled=true;
    dimension.replaceChildren();
    listing.replaceChildren();
    cm.value=photo.value='';
    photo.disabled=false;
    for(const key of ['result','match'])get(key).textContent='';
  }
  function summary(){
    const n=seen.size;
    get('summary').textContent=n?'Unique test photos: '+n+' · Correct first result: '+counts.matched+
      ' · Incorrect: '+counts.missed+' · Ties: '+counts.ambiguous+' · Unavailable: '+counts.unavailable+
      '. This sample only.':'No test photos counted.';
  }
  clearListing();
  picker.replaceChildren();
  picker.disabled=true;
  status.textContent='';
  load.disabled=false;
  summary();
  load.onclick=async()=>{
    clearListing();
    const version=generation;
    seen.clear();
    for(const key in counts)counts[key]=0;
    summary();
    products=[];options=[];
    load.disabled=picker.disabled=true;
    picker.replaceChildren(new Option('Choose an SKU',''));
    status.textContent='Loading marketplace…';
    try{
      const result=await inquiryFetch('/api/v1/products','GET',undefined);
      if(!current(version))return;
      products=result.data;
      for(const {product,variants} of products)for(const variant of variants){
        const index=options.push({product,variant})-1;
        picker.add(new Option([variant.sku,product.title,variant.sizeName].join(' · '),String(index)));
      }
      picker.disabled=!options.length;
      status.textContent=options.length+' variants in the public catalogue.';
    }catch{if(current(version))status.textContent='Catalogue unavailable.';}
    finally{if(current(version))load.disabled=false;}
  };
  picker.onchange=async()=>{
    clearListing();
    status.textContent='';
    if(!picker.value)return;
    const version=generation,{product,variant}=options[Number(picker.value)];
    const base='/api/v1/products/'+encodeURIComponent(product.slug);
    status.textContent='Checking listing…';
    try{
      const [detail,questions]=await Promise.all([inquiryFetch(base),inquiryFetch(base+'/questions')]);
      if(!current(version))return;
      const row=detail.data;
      const selected=row.variants.find(v=>v.id===variant.id&&v.sizeName===variant.sizeName&&v.sku===variant.sku);
      if(row.product.id!==product.id||!selected)throw Error();
      const sizes=new Set(row.variants.map(v=>v.sizeName.trim()).filter(Boolean));
      const chart=row.sizeChart||[],measure=chart.find(r=>r.size===selected.sizeName.trim());
      status.textContent='Sizes with measurements: '+chart.filter(r=>sizes.has(r.size)).length+' / '+sizes.size+
        (selected.availableStock>0?'':' · Selected variant out of stock');
      const link=document.createElement('a');
      link.href='/product/'+encodeURIComponent(product.slug);
      link.target='_blank';link.rel='noopener noreferrer';
      link.textContent='Open buyer view';
      listing.append(link,document.createTextNode(questions.videoId?' · Published video ID '+questions.videoId+
        '. Check playback in the buyer view.':' · No published video.'));
      fields.disabled=false;
      for(const [key,label] of Object.entries(sizeDimensions)){
        if(measure?.[key]!=null)dimension.add(new Option(label,key));
      }
      cm.disabled=dimension.disabled=!dimension.options.length;
      const compare=()=>{
        const value=measure?.[dimension.value];
        get('result').textContent=value==null?'No measurements for this size.':!cm.value?'Enter the independent measurement.':
          !cm.validity.valid?'Enter 0.1 to 2000 cm with up to one decimal place.':
          (value===cm.valueAsNumber?'Matches':'Mismatch')+' · Listing shows '+value+' cm ('+Math.round(value/2.54*100)/100+' in).';
      };
      cm.oninput=compare;
      dimension.onchange=()=>{cm.value='';compare();};
      compare();
      photo.onchange=async()=>{
        const file=photo.files[0],note=get('match');
        photo.value='';
        if(!file)return;
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>6000000){
          note.textContent='Choose a JPEG, PNG or WebP up to 6 MB.';return;
        }
        photo.disabled=true;
        note.textContent='Comparing current covers…';
        let bitmap;
        try{
          bitmap=await createImageBitmap(file,{resizeWidth:48,resizeHeight:48});
          if(!current(version))return;
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=48;
          const ctx=canvas.getContext('2d');
          ctx.drawImage(bitmap,0,0);
          const target=photoFeatures(ctx);
          const fingerprint=await crypto.subtle.digest('SHA-256',target.buffer);
          const key=new Uint8Array(fingerprint).join('.');
          if(!current(version))return;
          if(seen.has(key)){note.textContent='Already tested. Excluded from totals.';return;}
          const matches=await rankPhotoPieces(target,()=>current(version),products);
          if(!current(version))return;
          const outcome=photoOutcome(matches,product.id);
          if(outcome==='duplicate'){note.textContent='Identical to a catalogue cover. Use a separate photo.';return;}
          seen.add(key);counts[outcome]++;
          note.textContent={matched:'Correct first result.',missed:'Incorrect first result.',ambiguous:'Tied first result.',unavailable:'Expected listing not in comparable covers.'}[outcome];
          if(outcome==='missed')note.textContent+=' Found '+matches[0].item.product.title;
          summary();
        }catch{if(current(version))note.textContent='Could not test this photo. Excluded from totals.';}
        finally{bitmap?.close();if(current(version))photo.disabled=false;}
      };
    }catch{if(current(version))status.textContent='Listing unavailable or changed. Reload the catalogue.';}
  };
}
