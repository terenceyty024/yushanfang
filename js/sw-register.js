/* 注册 Service Worker（file:// 下跳过） */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./sw.js').catch(function () { /* 不影响主功能 */ });
  });
}
