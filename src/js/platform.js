// What differs between the TVs: Samsung (Tizen), LG (webOS) and Android TV / Fire TV (its player: native.js).
// Everything else is one app. (IS_TIZEN / IS_WEBOS / IS_ANDROID are in util.js)
const Platform = (() => {
  const MOONLIGHT = IS_TIZEN ? 'MoonLightS.MoonlightWasm' : 'com.limelight.webos';

  // the remote's media keys: Samsung sends them only when asked for; LG always does
  function registerKeys() {
    if (!IS_TIZEN) return;
    ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward', 'MediaTrackNext', 'MediaTrackPrevious'].forEach((k) => {
      try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* not on this TV */ }
    });
  }

  // Back on Home: leave the app
  function exit() {
    if (IS_TIZEN) { try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* */ } return; }
    if (IS_WEBOS) { try { window.close(); } catch (e) { /* */ } return; }
    if (IS_ANDROID) IvfAndroid.exit();
  }

  // no screen saver while a film plays (LG keeps it off by itself while a video plays)
  // Back on only 2 s later: straight after a film closes the call waits for the TV to finish stopping the
  // video, and the whole app with it (0.36-0.46 s frozen on Back, S90D 2026-12-12). The next film / episode
  // starting within that time: it is still off, nothing to do.
  let saverTimer = 0;
  function screenSaver(on) {
    if (IS_ANDROID) IvfAndroid.keepAwake('video', !on);
    if (!IS_TIZEN) return;
    const set = () => {
      saverTimer = 0;
      try {
        const S = webapis.appcommon.AppCommonScreenSaverState;
        webapis.appcommon.setScreenSaver(on ? S.SCREEN_SAVER_ON : S.SCREEN_SAVER_OFF);
      } catch (e) { /* not on this TV */ }
    };
    if (saverTimer) { clearTimeout(saverTimer); saverTimer = 0; if (!on) return; }
    if (on) saverTimer = setTimeout(set, 2000); else set();
  }

  // Games tile: open the Moonlight app; fail() when it isn't installed
  function launchMoonlight(fail) {
    if (IS_TIZEN) {
      const plain = () => { try { tizen.application.launch(MOONLIGHT, () => {}, fail); } catch (e) { fail(); } };
      try {
        const ctl = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/default', null, null, null, null);
        tizen.application.launchAppControl(ctl, MOONLIGHT, () => {}, plain, { onsuccess() {}, onfailure() {} });
      } catch (e) { plain(); }
      return true;
    }
    if (IS_WEBOS) {
      try {
        const bridge = new PalmServiceBridge();
        bridge.onservicecallback = (msg) => { let r = {}; try { r = JSON.parse(msg); } catch (e) { /* */ } if (!r.returnValue) fail(); };
        bridge.call('luna://com.webos.applicationManager/launch', JSON.stringify({ id: MOONLIGHT }));
      } catch (e) { fail(); }
      return true;
    }
    if (IS_ANDROID) { if (!IvfAndroid.moonlight()) fail(); return true; }
    return false;
  }

  return { name: IS_TIZEN ? 'Samsung TV' : IS_WEBOS ? 'LG TV' : IS_ANDROID ? JSON.parse(IvfAndroid.info()).name : 'Browser', tv: IS_TIZEN || IS_WEBOS || IS_ANDROID, registerKeys, exit, screenSaver, launchMoonlight };
})();
