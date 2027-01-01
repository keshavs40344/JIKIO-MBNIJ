const returnReasonLabels = new Map([
  ['DAMAGED', 'Arrived damaged'], ['WRONG_ITEM', 'Received the wrong item'], ['FIT', 'Size or fit'],
  ['NOT_AS_DESCRIBED', 'Different from the listing'], ['EXCHANGE', 'Exchange request'], ['OTHER', 'Another reason'],
]);
const returnStatusLabels = new Map([
  ['REQUESTED', 'Pending review'], ['APPROVED', 'Approved'], ['REJECTED', 'Declined'],
  ['PICKUP_SCHEDULED', 'Pickup scheduled'], ['RECEIVED_QC_PENDING', 'Received for inspection'],
  ['QC_PASSED', 'Inspection passed'], ['QC_FAILED', 'Inspection failed'], ['REFUNDED', 'Refunded'],
]);
const returnDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });

function renderOrderReturnControl(orderId, item, available) {
  if (available === undefined) return '';
  if (available === 0) return '<a href="/account/returns" class="return-text-link">Track return</a>';
  return `<details class="return-control">
    <summary aria-label="Request return for ${escapeHtml(item.productName)}">Request return</summary>
    <form class="return-form" data-order-return="${escapeHtml(orderId)}" data-order-item="${escapeHtml(item.id)}">
      <div class="return-fields">
        ${available > 1 ? `<label>Quantity (up to ${available})<input name="quantity" type="number" min="1" max="${available}" value="1" required></label>` : '<input name="quantity" type="hidden" value="1">'}
        <label>Reason<select name="reason" required><option value="">Select a reason</option>
          ${Array.from(returnReasonLabels, ([value, label]) => `<option value="${value}">${label}</option>`).join('')}
        </select></label>
      </div>
      <label>Details (include desired size or colour for exchanges)<textarea name="notes" maxlength="600" rows="3"></textarea></label>
      <small>Exchange requests require review. No replacement is reserved or dispatched here.</small>
      <button type="submit" class="btn btn-gold btn-sm">Submit request</button>
      <p class="return-form-message" role="status"></p>
    </form>
  </details>`;
}

function exchangeControls(row,admin){
  if(row.reason!=='EXCHANGE'||row.status!=='APPROVED')return '';
  const labels={INSPECTED:'Inspection passed',FAILED:'Inspection failed',DISPATCHED:'Replacement dispatched',DELIVERED:'Replacement delivered'};
  const text=labels[row.exchangeStage]||'Awaiting return inspection';
  const summary='<p><strong>'+text+'</strong>'+(row.replacementSku?' · '+escapeHtml(row.replacementSku)+' · Tracking '+escapeHtml(row.exchangeTracking):'')+'</p>';
  if(!admin||['FAILED','DELIVERED'].includes(row.exchangeStage))return summary;
  let fields;
  if(!row.exchangeStage)fields=`
    <label>Returned item inspection<select name="stage" required>
    <option value="">Select result</option><option value="INSPECTED">Received and passed</option><option value="FAILED">Failed inspection</option></select></label>
    <label>Reason if failed<textarea name="response" maxlength="600"></textarea></label>`;
  else if(row.exchangeStage==='INSPECTED')fields=`
    <input type="hidden" name="stage" value="DISPATCHED">
    <label>Same product, equal price SKU<input name="sku" required maxlength="120"></label>
    <label>Carrier tracking reference<input name="tracking" required maxlength="80"></label>
    <p>Record a confirmed dispatch only. This deducts replacement stock. Carrier booking is separate.</p>`;
  else fields='<input type="hidden" name="stage" value="DELIVERED"><p>Confirm receipt of the replacement.</p>';
  return summary+`<form class="return-form" data-exchange="${escapeHtml(row.id)}">${fields}
    <button class="btn btn-gold btn-sm">Record update</button><p role="status"></p></form>`;
}

document.addEventListener('submit',async event=>{
  const form=event.target;
  if(!form.matches('[data-exchange]'))return;
  event.preventDefault();
  const token=state.adminToken,button=form.querySelector('button');
  if(!token||button.disabled)return;
  const body=Object.fromEntries(new FormData(form));
  if(body.stage==='INSPECTED')delete body.response;
  if(!confirm('Record this exchange update?'))return;
  button.disabled=true;
  try{
    await returnApi('/api/v1/admin/returns/'+encodeURIComponent(form.dataset.exchange)+'/exchange',token,'PATCH',body);
    if(token===state.adminToken)await loadOrderReturns('admin',returnPanels.get('admin').offset,'Exchange updated.');
  }catch(error){form.querySelector('[role=status]').textContent=error.message;}
  finally{button.disabled=false;}
});

function renderReturnCard(request, portal, enabled) {
  const showDecision = portal === 'admin' && request.status === 'REQUESTED';
  return `<article class="return-card">
    <header>
      <p>${portal === 'customer'
        ? `<a class="return-text-link" href="/account/orders/${encodeURIComponent(request.orderId)}">Order ${escapeHtml(request.orderNumber)}</a>`
        : `Order ${escapeHtml(request.orderNumber)}`}${request.isDemo ? ' · Demo order' : ''}</p>
      <span class="return-status" data-status="${escapeHtml(request.status)}">${returnStatusLabels.get(request.status) || 'Under review'}</span>
    </header>
    ${request.items.map(item => `<div class="return-item">
      <h3>${escapeHtml(item.productName)}</h3>
      <p>${escapeHtml(request.sellerStoreName)} · ${escapeHtml(item.size)} · Qty ${item.quantity}</p>
      ${item.notes ? `<p class="return-note">${escapeHtml(item.notes)}</p>` : ''}
    </div>`).join('')}
    <p class="return-meta">${escapeHtml(returnReasonLabels.get(request.reason) || request.reason)} · Requested ${returnDate.format(new Date(request.createdAt))}</p>
    ${request.response ? `<div class="return-response"><strong>Response from JIKIO</strong><p class="return-note">${escapeHtml(request.response)}</p></div>` : ''}
    ${exchangeControls(request,portal==='admin'&&enabled)}
    ${showDecision ? `<details class="return-control">
      <summary>Review request</summary>
      <form class="return-form" data-return-decision="${escapeHtml(request.id)}">
        <label>Decision<select name="decision" required>
          <option value="">Select a decision</option><option value="APPROVED">Approve</option><option value="REJECTED">Decline</option>
        </select></label>
        <label>Message to customer<textarea name="response" maxlength="600" rows="3" placeholder="Required when declining"></textarea></label>
        <button type="submit" class="btn btn-gold btn-sm">Save decision</button>
        <p class="return-form-message" role="status"></p>
      </form>
    </details>` : ''}
  </article>`;
}

async function returnApi(url, token, method = 'GET', body) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || 'Something went wrong. Try again.');
  return result;
}

const returnPanels = new Map();
function initReturnViews() {
for (const panel of document.querySelectorAll('[data-return-list]')) {
  const portal = panel.dataset.returnList;
  if (returnPanels.has(portal)) continue;
  const view = {
    rows: panel.querySelector('.return-list-rows'), message: panel.querySelector('.return-list-message'),
    pagination: panel.querySelector('.return-list-pages'), filter: panel.querySelector('select'),
    previous: panel.querySelector('[data-return-page="prev"]'), next: panel.querySelector('[data-return-page="next"]'),
    offset: 0, pageSize: 20, requestId: 0,
  };
  view.filter?.addEventListener('change', () => loadOrderReturns(portal));
  view.previous.addEventListener('click', () => loadOrderReturns(portal, Math.max(0, view.offset - view.pageSize)));
  view.next.addEventListener('click', () => loadOrderReturns(portal, view.offset + view.pageSize));
  returnPanels.set(portal, view);
}
}

async function loadOrderReturns(portal, offset = 0, confirmation = '') {
  const token = state[`${portal}Token`];
  if (!token) return;
  const view = returnPanels.get(portal);
  const requestId = ++view.requestId;
  const params = new URLSearchParams({ offset: String(offset) });
  if (view.filter) params.set('status', view.filter.value);
  view.rows.replaceChildren();
  view.pagination.hidden = true;
  view.message.textContent = 'Loading requests…';
  try {
    const result = await returnApi(`/api/v1/${portal}/returns?${params}`, token);
    if (view.requestId !== requestId || state[`${portal}Token`] !== token) return;
    view.offset = offset;
    if (result.hasMore) view.pageSize = result.data.length;
    view.rows.innerHTML = result.data.map(request => renderReturnCard(request, portal, result.exchangeEnabled)).join('');
    view.message.textContent = confirmation || (result.data.length ? '' : portal === 'customer'
      ? 'No return requests yet. You can start one from a delivered order.' : 'No requests in this queue.');
    view.pagination.hidden = !offset && !result.hasMore;
    view.previous.disabled = offset === 0;
    view.next.disabled = !result.hasMore;
  } catch (error) {
    if (view.requestId === requestId) view.message.textContent = error.message;
  }
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('[data-order-return]')) return;
  event.preventDefault();
  const token = state.customerToken;
  if (!token) return;
  const { orderReturn: orderId, orderItem: orderItemId } = form.dataset;
  const message = form.querySelector('[role="status"]');
  const button = form.querySelector('button');
  const input = new FormData(form);
  button.disabled = true;
  message.textContent = '';
  try {
    if(input.get('reason')==='EXCHANGE'&&!input.get('notes')?.trim())throw Error('Enter your preferred size or colour.');
    await returnApi(`/api/v1/customer/orders/${encodeURIComponent(orderId)}/returns`, token, 'POST', {
      orderItemId, quantity: Number(input.get('quantity')), reason: input.get('reason'), notes: input.get('notes'),
    });
    if (token === state.customerToken && state.currentPath?.replace(/\/$/, '') === `/account/orders/${orderId}`) {
      await navigateTo('/account/returns');
      document.getElementById('customer-returns-title')?.focus();
    }
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('[data-return-decision]')) return;
  event.preventDefault();
  const token = state.adminToken;
  if (!token) return;
  const message = form.querySelector('[role="status"]');
  const input = new FormData(form);
  const decision = input.get('decision');
  const response = String(input.get('response')).trim();
  if (decision === 'REJECTED' && !response) {
    message.textContent = 'Add a short explanation for the customer.';
    form.elements.response.focus();
    return;
  }
  const button = form.querySelector('button');
  button.disabled = true;
  message.textContent = '';
  try {
    await returnApi(`/api/v1/admin/returns/${encodeURIComponent(form.dataset.returnDecision)}`, token, 'PATCH', { decision, response });
    if (token === state.adminToken) {
      await loadOrderReturns('admin', returnPanels.get('admin').offset, decision === 'APPROVED' ? 'Return approved.' : 'Return declined.');
    }
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
