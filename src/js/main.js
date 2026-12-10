// Start: Home straight away when signed in (drawn from the last start's tiles), else sign-in.
(function () {
  Platform.registerKeys();
  UI.push(Api.signedIn() ? HomeScreen() : Api.accounts().length ? UsersScreen() : ConnectScreen());
  window.__ivf2Ready = performance.now(); // (for speed measurements)
  // the phone remote's connection to the server (connects once signed in; checked again every 30 s)
  setTimeout(Remote.check, 1500);
  setInterval(Remote.check, 30000);
})();
