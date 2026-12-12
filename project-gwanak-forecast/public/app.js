'use strict';
(() => {
  const $ = id => document.getElementById(id);
  let figures = [];
  const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function renderGallery() {
    const category = $('figure-category').value;
    const list = figures.filter(figure => category === 'all' || figure.category === category);
    $('figure-gallery').innerHTML = list.map(f => `<figure class="research-figure"><button type="button" data-figure="${f.id}" aria-label="${escapeHtml(f.title)} 원본 확대"><img src="${f.src}" alt="그림 ${f.id}. ${escapeHtml(f.title)}" loading="lazy" width="1920" height="1080"></button><figcaption><b><span class="figure-number">${f.id}</span>${escapeHtml(f.title)}</b><span>확대 ↗</span></figcaption></figure>`).join('');
    $('figure-count').textContent = list.length + '개 그림';
  }
  function showFigure(id) {
    const f = figures.find(item => item.id === id); if (!f) return;
    $('dialog-title').textContent = f.id + ' / ' + f.title;
    $('dialog-image').src = f.src; $('dialog-image').alt = f.title + ' 원본 분석 결과';
    $('dialog-download').href = f.src; $('dialog-download').download = 'LauD_' + f.id + '.png';
    $('dialog-basis').textContent = f.basis + ' · 원본의 색상·주석·범례를 보존했습니다.';
    $('figure-dialog').showModal();
  }
  window.showAtlasFigure = showFigure;
  document.addEventListener('click', event => { const button = event.target.closest('[data-figure]'); if (button) showFigure(button.dataset.figure); });
  $('figure-category').addEventListener('change', renderGallery);
  $('close-dialog').addEventListener('click', () => $('figure-dialog').close());
  $('figure-dialog').addEventListener('click', event => {
    if (event.target !== $('figure-dialog')) return;
    const box = $('figure-dialog').getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) $('figure-dialog').close();
  });
  fetch('data/figures.json').then(response => { if (!response.ok) throw new Error('그림 목록 불러오기 실패'); return response.json(); }).then(data => { figures = data; renderGallery(); }).catch(() => { $('figure-gallery').innerHTML = '<a href="assets/figures/00.png">주요결과 요약 원본 보기</a>'; });
  const observer = new IntersectionObserver(entries => entries.filter(entry => entry.isIntersecting).forEach(entry => document.querySelectorAll('.masthead nav a').forEach(link => link.classList.toggle('active', link.hash === '#' + entry.target.id))), { rootMargin:'-10% 0px -75% 0px' });
  document.querySelectorAll('#main > section[id]').forEach(section => observer.observe(section));
})();
