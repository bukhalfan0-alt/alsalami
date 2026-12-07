'use strict';
const p = new URLSearchParams(location.search);
document.getElementById('site').textContent = p.get('site') || '';
document.getElementById('back').addEventListener('click', () => (history.length > 2 ? history.go(-2) : window.close()));
