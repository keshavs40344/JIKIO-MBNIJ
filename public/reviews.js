const reviewById = id => document.getElementById(id);
let productReviewPanel, reviewJump, reviewForm;
const reviewDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
let activeReviewSlug;
let productReviewRequest = 0;
let reviewQueueRequest = 0;
let reviewQueueOffset = 0;
let reviewQueueStep = 20;

function resetProductReviews() {
  productReviewRequest++;
  activeReviewSlug = undefined;
  productReviewPanel.hidden = true;
  reviewJump.hidden = true;
  reviewForm.reset();
  reviewById('write-review').open = false;
  reviewById('review-form-status').textContent = '';
}

function reviewStars(rating) {
  return `<span class="review-stars" aria-hidden="true">${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</span><span class="screen-reader-only">${rating} out of 5 stars</span>`;
}

function reviewCard(review, actions = '') {
  const kind = review.isDemo ? 'Verified demo order' : 'Verified order';
  return `<article class="review-entry">
    ${review.productTitle ? `<p class="review-product">${escapeHtml(review.productTitle)}</p>` : ''}
    ${reviewStars(review.rating)}<h3>${escapeHtml(review.title)}</h3>
    <p class="review-body">${escapeHtml(review.body)}</p>
    <p class="review-meta">${kind} <span aria-hidden="true">·</span> <time datetime="${escapeHtml(review.createdAt)}">${reviewDate.format(new Date(review.createdAt))}</time></p>
    ${actions}</article>`;
}

function renderReviewSummary(counts, total) {
  if (!total) return '';
  const average = counts.reduce((sum, count, index) => sum + count * (index + 1), 0) / total;
  const label = `${total} ${total === 1 ? 'review' : 'reviews'}`;
  reviewJump.hidden = false;
  reviewJump.textContent = `${average.toFixed(1)} / 5 · ${label}`;
  const bars = counts.map((count, index) => `<div class="review-bar">
    <span>${index + 1}★</span><progress aria-label="${index + 1} stars: ${count} of ${total} reviews" value="${count}" max="${total}"></progress><span>${count}</span>
  </div>`).reverse().join('');
  return `<p class="review-average"><strong>${average.toFixed(1)}</strong><span> / 5</span></p>
    <p class="review-meta">Based on ${label}</p><div class="review-breakdown">${bars}</div>`;
}

async function loadProductReviews(slug) {
  const requestId = ++productReviewRequest;
  activeReviewSlug = slug;
  const message = reviewById('pdp-review-status');
  const list = reviewById('pdp-review-list');
  const summary = reviewById('pdp-review-summary');
  const writer = reviewById('write-review');
  const signIn = reviewById('review-sign-in');
  productReviewPanel.hidden = false;
  writer.hidden = true;
  signIn.hidden = true;
  reviewJump.hidden = true;
  summary.replaceChildren();
  list.replaceChildren();
  message.textContent = 'Loading reviews…';
  try {
    const response = await fetch(scopedURL(`/api/v1/products/${encodeURIComponent(slug)}/reviews`), {
      headers: state.customerToken ? { Authorization: `Bearer ${state.customerToken}` } : {},
    });
    if (!response.ok) throw new Error('Reviews are unavailable right now.');
    const { data } = await response.json();
    if (requestId !== productReviewRequest) return;
    const total = data.counts.reduce((sum, count) => sum + count, 0);
    summary.innerHTML = renderReviewSummary(data.counts, total);
    list.innerHTML = data.reviews.map(review => reviewCard(review)).join('');
    if (!total) list.innerHTML = '<p class="review-empty">Be the first buyer to share how this piece wears.</p>';
    if (total > data.reviews.length) list.insertAdjacentHTML('beforeend',
      `<p class="review-meta">Showing the ${data.reviews.length} most recent reviews.</p>`);
    writer.hidden = data.viewer !== 'ELIGIBLE';
    signIn.hidden = data.viewer !== 'GUEST';
    message.textContent = {
      UNAVAILABLE: 'You can review this item after delivery.',
      PENDING: 'Your review is awaiting moderation.',
      APPROVED: 'Your review is published.',
      REJECTED: 'Your review was declined.',
    }[data.viewer] || '';
  } catch (error) {
    if (requestId === productReviewRequest) message.textContent = error.message;
  }
}

function initProductReviewView() {
  productReviewPanel = reviewById('pdp-reviews');
  reviewJump = reviewById('pdp-reviews-jump');
  reviewForm = reviewById('review-form');
  reviewJump.addEventListener('click', () => reviewById('pdp-reviews-title').focus());
reviewById('review-sign-in').addEventListener('click', () => showPortalSignIn('customer'));
reviewForm.addEventListener('submit', async event => {
  event.preventDefault();
  const slug = activeReviewSlug;
  if (!slug || !state.customerToken) return;
  const button = reviewForm.querySelector('button');
  const message = reviewById('review-form-status');
  const fields = new FormData(reviewForm);
  button.disabled = true;
  message.textContent = '';
  try {
    const response = await fetch(scopedURL(`/api/v1/products/${encodeURIComponent(slug)}/reviews`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.customerToken}` },
      body: JSON.stringify({ rating: Number(fields.get('rating')), title: fields.get('title'), body: fields.get('body') }),
    });
    if (response.status === 401 && activeReviewSlug === slug) {
      showPortalSignIn('customer');
      return;
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || 'The review could not be submitted.');
    if (activeReviewSlug !== slug) return;
    reviewForm.reset();
    reviewById('write-review').open = false;
    await loadProductReviews(slug);
    reviewById('pdp-reviews-title').focus({ preventScroll: true });
  } catch (error) {
    if (activeReviewSlug === slug) message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
}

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
