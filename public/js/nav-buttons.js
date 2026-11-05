document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-href]');
  if (!button || button.disabled) return;
  if (event.ctrlKey || event.metaKey) window.open(button.dataset.href, '_blank', 'noopener');
  else location.href = button.dataset.href;
});
