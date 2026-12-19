"use strict";
/* Routing: ?join[=CODE] → player, otherwise host. */
(function boot() {
  const params = new URLSearchParams(location.search);
  if (params.has('join')) playerMain((params.get('join') || '').toUpperCase());
  else hostMain();
})();
