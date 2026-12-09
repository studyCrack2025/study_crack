(function() {
  'use strict';
const dialog = document.querySelector('#demo-dialog');
const openButton = document.querySelector('.demo-open');
const zoomButton = document.querySelector('.demo-zoom');
const demoScroll = document.querySelector('.demo-scroll');
const preview = document.querySelector('.demo-window');
const load = () => import('/studycrack-mobile-app/dist/jungsi-calculator.bundle.js').catch(() => {
  for (const node of document.querySelectorAll('[data-jcalc-demo]')) node.textContent = '시연 화면을 불러오지 못했습니다.';
});
const observer = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); void load(); }
});
observer.observe(preview);

openButton.addEventListener('click', () => {
  observer.disconnect();
  void load();
  dialog.showModal();
  document.querySelector('.demo-close').focus();
});
document.querySelector('.demo-close').addEventListener('click', () => dialog.close());
zoomButton.addEventListener('click', () => {
  const enlarged = demoScroll.classList.toggle('is-zoomed');
  zoomButton.setAttribute('aria-pressed', String(enlarged));
  zoomButton.textContent = enlarged ? '화면에 맞추기 −' : '원본 크기로 확대 +';
});
dialog.addEventListener('close', () => {
  demoScroll.classList.remove('is-zoomed');
  zoomButton.setAttribute('aria-pressed', 'false');
  zoomButton.textContent = '원본 크기로 확대 +';
  demoScroll.scrollTo(0, 0);
  openButton.focus({ preventScroll: true });
});

})();
