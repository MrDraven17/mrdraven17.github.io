/* Keep internal destinations off the hover surface,
   and hand it back to the native link for the duration of an activation. */
(() => {
  if (!matchMedia('(any-hover: hover)').matches) return;
  const destinations = new WeakMap();
  const activating = new WeakSet();
  function prepare(link) {
    if (activating.has(link)) return;
    const url = link.getAttribute('href');
    if (!url || link.protocol !== location.protocol || link.host !== location.host) return;
    destinations.set(link, url);
    link.removeAttribute('href');
    link.setAttribute('role', 'link');
    if (!link.hasAttribute('tabindex')) link.tabIndex = 0;
  }
  function scan(node) {
    if (node.matches?.('a[href]')) prepare(node);
    node.querySelectorAll?.('a[href]').forEach(prepare);
  }
  scan(document);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') prepare(record.target);
      else record.addedNodes.forEach(scan);
    }
  }).observe(document.documentElement, {childList:true, subtree:true, attributes:true, attributeFilter:['href']});
  function activate(event) {
    const link = event.target.closest?.('a');
    if (destinations.has(link) && !link.hasAttribute('href')) {
      activating.add(link);
      setTimeout(() => { activating.delete(link); prepare(link); }, 0);
      link.setAttribute('href', destinations.get(link));
    }
  }
  for (const type of ['click','auxclick','contextmenu']) window.addEventListener(type,activate,true);
  window.addEventListener('keydown', event => {
    if (event.key === 'Enter' && destinations.has(event.target) && !event.target.hasAttribute('href')) {
      event.preventDefault();
      event.target.click();
    }
  });
})();
