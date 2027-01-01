const reviewById = id => document.getElementById(id);
let productReviewPanel, reviewJump, reviewForm;
const reviewDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
let activeReviewSlug;
let productReviewRequest = 0;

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


function inquiryButton(parent,label,action) {
  const btn=document.createElement('button');
  btn.className='btn btn-outline-dark btn-sm';
  btn.type='button';
  btn.textContent=label;
  btn.onclick=async()=>{
    if(btn.disabled)return;
    btn.disabled=true;
    try {await action();} finally {btn.disabled=false;}
  };
  parent.append(btn);
}
function inquiryPages(parent,offset,more,load) {
  if(offset)inquiryButton(parent,'Previous',()=>load(offset-20));
  if(more)inquiryButton(parent,'Next',()=>load(offset+20));
}
async function inquiryFetch(url,method='GET',body,token) {
  const res=await fetch(url,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    cache:'no-store',body:JSON.stringify(body)});
  if(!res.ok)throw new Error(res.status===409?'This request is already open or has been updated.':res.status===400?
    'Check your text length and remove any contact details.':'Unable to process this request. Check your sign-in and retry.');
  return res.json();
}
let questionEpoch=0;
async function loadPieceQuestions(slug,offset=0) {
  const request=++questionEpoch,epoch=routeEpoch;
  const current=()=>epoch===routeEpoch&&request===questionEpoch;
  const url=scopedURL('/api/v1/products/'+encodeURIComponent(slug)+'/questions');
  const answers=reviewById('piece-answers'),form=reviewById('piece-question'),status=reviewById('piece-feedback');
  const media=reviewById('piece-video');
  media.replaceChildren();
  answers.textContent='Loading questions…';
  reviewById('piece-questions').hidden=false;
  status.textContent=state.customerToken?'':'Sign in as a customer to ask a question.';
  form.hidden=!state.customerToken;
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button');
    if(!current()||!state.customerToken||button.disabled)return;
    button.disabled=true;
    try {
      await inquiryFetch(url,'POST',{message:form.elements.question.value},state.customerToken);
      if(current()){form.reset();status.textContent='Question received. Track it under Account.';}
    }catch(e){if(current())status.textContent=e.message;}
    finally{button.disabled=false;}
  };
  try {
    const result=await inquiryFetch(url+(url.includes('?')?'&':'?')+'offset='+offset);
    if(!current())return;
    if(result.sampleReel){
      const product=state.activePdpProduct;
      const show=()=>{
        if(current()&&product?.images?.length&&typeof mountSampleReel==='function')
          mountSampleReel(media,product.images.map(productImage),[product.title,product.fabricMaterial||'Fabric detail',product.occasion||'Occasion edit']);
      };
      if(typeof mountSampleReel==='function')show();
      else{
        const script=document.createElement('script');
        script.src='/demo-showcase.js';script.onload=show;
        document.head.append(script);
      }
    }
    if(/^[A-Za-z0-9_-]{11}$/.test(result.videoId||'')){
      inquiryButton(media,'Play product video on YouTube',()=>{
        const frame=document.createElement('iframe');
        frame.title='Product video';
        frame.src='https://www.youtube-nocookie.com/embed/'+result.videoId;
        frame.allowFullscreen=true;
        frame.style.cssText='width:100%;aspect-ratio:16/9;border:0';
        media.replaceChildren(frame);
      });
    }
    answers.textContent=result.data.length?'':'No published questions yet.';
    for(const item of result.data){
      const detail=document.createElement('details'),title=document.createElement('summary');
      title.textContent=item.question;
      detail.append(title,item.answer);answers.append(detail);
    }
    inquiryPages(answers,offset,result.hasMore,n=>loadPieceQuestions(slug,n));
  }catch(e){if(current())answers.textContent=e.message;}
}
let buyerRequestEpoch=0;
async function loadBuyerRequests(offset=0) {
  const box=reviewById('buyer-requests'),token=state.customerToken,request=++buyerRequestEpoch;
  const current=()=>token===state.customerToken&&request===buyerRequestEpoch&&box.isConnected;
  box.textContent='Loading…';
  try {
    const result=await inquiryFetch('/api/v1/customer/inquiries?offset='+offset,'GET',undefined,token);
    if(!current())return;
    box.textContent=result.data.length?'':'No requests.';
    for(const row of result.data){
      const line=document.createElement('p');
      line.textContent=[row.title,row.status,row.message,row.answer].filter(Boolean).join(' · ');
      box.append(line);
      if(row.eligibleAfter&&!row.canErase)line.textContent+=' · You may confirm deletion after '+new Date(row.eligibleAfter).toLocaleString();
      if(row.canErase){
        const details=document.createElement('details'),title=document.createElement('summary');
        title.textContent='Permanently delete this account';
        const note=document.createElement('p'),field=document.createElement('input');
        note.textContent='Deletes your profile, saved addresses, wishlist, questions and sessions. Accounts with orders or staff links require separate review. Security logs and browser data may remain.';
        field.type='password';field.autocomplete='current-password';field.placeholder='Current password';
        field.setAttribute('aria-label','Current password');
        details.append(title,note,field);
        box.append(details);
        inquiryButton(details,'Delete permanently',async()=>{
          if(!current()||!field.value||!confirm('Permanently delete your account? This cannot be undone.'))return;
          const password=field.value;
          field.value='';
          try{
            const response=await fetch('/api/v1/customer/inquiries/'+encodeURIComponent(row.id)+'/erase',{
              method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
              body:JSON.stringify({password,confirm:'DELETE'})});
            if(response.ok&&state.customerToken===token){
              saveCustomerSession(null);
              state.customerToken=null;
              window.location.replace('/');
              return;
            }
            if(current())line.textContent=response.status===409?'Account retained. Review your request and order history.':'Account retained. Check your password and eligibility.';
          }catch{if(current())line.textContent='Deletion unconfirmed. Check your account before retrying.';}
        });
      }
      if(['OPEN','REVIEWING'].includes(row.status))inquiryButton(box,'Withdraw',async()=>{
        if(!current()||!confirm('Withdraw this request?'))return;
        try {
          await inquiryFetch('/api/v1/customer/inquiries/'+encodeURIComponent(row.id),'DELETE',undefined,token);
          if(current()){reviewById('buyer-request-status').textContent='Request withdrawn.';await loadBuyerRequests(offset);}
        } catch(e){if(current())line.textContent=e.message;}
      });
    }
    inquiryPages(box,offset,result.hasMore,loadBuyerRequests);
  } catch(e){if(current())box.textContent=e.message;}
}
async function requestRemoval(){
  if(!confirm('Submit a deletion request for review? This does not delete your account now.'))return;
  const token=state.customerToken, status=reviewById('buyer-request-status');
  try{
    await inquiryFetch('/api/v1/customer/deletion-request','POST',{confirm:true},token);
    if(token===state.customerToken){status.textContent='Submitted for review.';await loadBuyerRequests();}
  }catch(e){if(token===state.customerToken)status.textContent=e.message;}
}
