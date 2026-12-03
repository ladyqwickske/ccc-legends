// cCc Legends — the live site, on the database Worker (since the switch).
// The database Worker: https://legends-db.ccc-hq.com
//   - every read and change of the pages is answered by the database;
//   - the Google Sheet is only kept as a backup.
window.CLOUDFLARE_WORKER_URL = 'https://legends-db.ccc-hq.com/';
window.IS_STAGING_SITE = false;

// Frontend should call the worker to avoid GAS CORS restrictions.
window.GAS_WEB_APP_URL = window.CLOUDFLARE_WORKER_URL;

// Sign-in pass (the Worker's src/auth.js), as on the Champions site.
// After a Google sign-in the Worker answers with its own pass, valid 30 days and
// renewed while the site is used. It is kept in this browser and sent with every
// request to the Worker, so officers stay signed in between visits; changes and
// officer-only pages need it. Every page's own login code keeps working as is:
// this only watches the requests to the Worker.
// (The Legends pages keep their login in 'leg_auth' as { email, allowed }.)
(function signInPass() {
	var SESSION_KEY = 'leg_session';
	var SESSION_EMAIL_KEY = 'leg_session_email';
	var SESSION_EXPIRES_KEY = 'leg_session_expires';
	var PAGE_AUTH_KEY = 'leg_auth';
	var LOGIN_KEYS = ['leg_auth', 'leg_portal_role', 'leg_portal_member'];
	var DAYS_30 = 30 * 24 * 3600 * 1000;

	function get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
	function set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
	function pageEmail() {
		try { return String((JSON.parse(get(PAGE_AUTH_KEY) || '{}') || {}).email || '').toLowerCase(); } catch (e) { return ''; }
	}
	function clearPass() { set(SESSION_KEY, ''); set(SESSION_EMAIL_KEY, ''); set(SESSION_EXPIRES_KEY, ''); }
	function clearLogin() { clearPass(); LOGIN_KEYS.forEach(function (k) { set(k, ''); }); }
	function passValid() {
		var exp = Date.parse(get(SESSION_EXPIRES_KEY));
		return !!get(SESSION_KEY) && !(exp && exp < Date.now());
	}

	// On every page load: signed in on the page but no (valid) pass → show as signed
	// out, so the next click on "Login" gets a pass. Signed out on the page → drop the pass.
	(function tidyUp() {
		var email = pageEmail();
		if (email && (!passValid() || get(SESSION_EMAIL_KEY).toLowerCase() !== email)) clearLogin();
		else if (!email && get(SESSION_KEY)) clearPass();
	})();

	// Decide before the page is drawn whether the visitor is signed in, so moving
	// between pages doesn't flash the "Login Required" box first (as on the
	// Champions site). The page's own login code still has the final say: it sets
	// #loginGate / #mainContent itself once it has loaded.
	(function markSignedIn() {
		var signedIn = false;
		try { var a = JSON.parse(get(PAGE_AUTH_KEY) || '{}') || {}; signedIn = !!(a.email && a.allowed); } catch (e) {}
		document.documentElement.classList.add(signedIn ? 'portal-signed-in' : 'portal-signed-out');
		var style = document.createElement('style');
		style.textContent = 'html.portal-signed-in #loginGate, html.portal-signed-in #loginBtn { display: none; }'
			+ ' html.portal-signed-out #mainContent { display: none; }'
			// Desktop menu: keep the links clear of Logout at the top right, a little
			// tighter on laptops, and the e-mail address only on wide screens.
			+ ' @media (min-width: 601px) { nav.tab-nav { padding-right: 110px; padding-left: 8px; } nav.tab-nav .nav-links a { padding-left: 12px; padding-right: 12px; white-space: nowrap; } }'
			+ ' @media (min-width: 601px) and (max-width: 1180px) { nav.tab-nav .nav-links a { padding-left: 7px; padding-right: 7px; font-size: 0.85em; } }'
			+ ' @media (min-width: 601px) and (max-width: 960px) { nav.tab-nav { padding-right: 96px; } nav.tab-nav .nav-links .nav-icon { display: none; } nav.tab-nav .nav-links a { padding-left: 5px; padding-right: 5px; font-size: 0.8em; } }'
			+ ' @media (min-width: 601px) and (max-width: 1500px) { nav.tab-nav #userEmail { display: none !important; } }'
			// Tablets (601–1024px, or a touch screen up to 1400px, e.g. a tablet held sideways):
			// the pages switch to the ☰ menu only up to 600px, so give tablets the same ☰ menu
			// here, as on the cCc Anatolia site (instead of the squeezed desktop bar).
			+ ' @media (min-width: 601px) and (max-width: 1024px), (min-width: 601px) and (max-width: 1400px) and (pointer: coarse) {'
			+ ' nav.tab-nav { flex-wrap: wrap !important; padding: 0 8px !important; align-items: center !important; }'
			+ ' nav.tab-nav .hamburger { display: flex !important; }'
			+ ' nav.tab-nav .login-bar { position: static !important; flex: 1 !important; justify-content: flex-end !important; padding: 4px 0 !important; gap: 6px !important; }'
			+ ' nav.tab-nav .nav-links { display: none !important; width: 100% !important; flex-direction: column !important; order: 10 !important; }'
			+ ' nav.tab-nav .nav-links.open { display: flex !important; }'
			+ ' nav.tab-nav .nav-links a { padding: 10px 12px !important; font-size: 0.9em !important; border-bottom: 1px solid var(--border) !important; }'
			+ ' nav.tab-nav .nav-links .nav-icon { display: inline !important; }'
			+ ' }';
		(document.head || document.documentElement).appendChild(style);
	})();

	// "Logout" on a page removes 'leg_auth': once it was there during this visit
	// and is gone, the pass is dropped too. (While signing in the page asks the
	// Worker first and only then stores 'leg_auth', so a missing key alone must
	// not drop the pass.)
	var seenPageEmail = !!pageEmail();

	var workerBase = String(window.CLOUDFLARE_WORKER_URL || '').replace(/\/+$/, '');
	if (!workerBase || typeof window.fetch !== 'function') return;
	var nativeFetch = window.fetch.bind(window);
	var noticeShown = false;

	function showSignInNotice(message) {
		if (noticeShown) return;
		noticeShown = true;
		var show = function () {
			var box = document.createElement('div');
			box.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:100000;'
				+ 'background:#232526;color:#f3f3f3;border:1px solid #26c2ba;border-radius:10px;padding:12px 16px;'
				+ 'font:14px Roboto,Arial,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.4);max-width:90vw;text-align:center;';
			box.textContent = message + ' ';
			var btn = document.createElement('button');
			btn.textContent = 'OK';
			btn.style.cssText = 'margin-left:10px;background:#26c2ba;color:#232526;border:0;border-radius:6px;padding:4px 12px;font-weight:600;cursor:pointer;';
			btn.onclick = function () { location.reload(); };
			box.appendChild(btn);
			document.body.appendChild(box);
		};
		if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
	}

	window.fetch = function (input, init) {
		var url = typeof input === 'string' ? input : (input && input.url) || '';
		if (String(url).replace(/\/+$/, '').indexOf(workerBase) !== 0) return nativeFetch(input, init);

		init = init ? Object.assign({}, init) : {};
		var headers = new Headers(init.headers || (typeof input !== 'string' && input && input.headers) || {});
		var isLogin = false;
		try {
			var body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
			isLogin = !!(body && body.idToken && !body.action);
		} catch (e) {}
		if (pageEmail()) seenPageEmail = true;
		else if (seenPageEmail && !isLogin) { clearPass(); seenPageEmail = false; }   // the page logged out
		if (!isLogin && passValid()) headers.set('X-CCC-Session', get(SESSION_KEY));
		init.headers = headers;

		return nativeFetch(input, init).then(function (res) {
			var renewed = res.headers.get('X-CCC-Session-Renew');
			if (renewed && get(SESSION_KEY)) {
				set(SESSION_KEY, renewed);
				set(SESSION_EXPIRES_KEY, new Date(Date.now() + DAYS_30).toISOString());
			}
			if (isLogin || res.status === 401) {
				return res.clone().json().then(function (data) {
					if (isLogin && data && data.success && data.session) {
						set(SESSION_KEY, data.session);
						set(SESSION_EMAIL_KEY, String(data.email || '').toLowerCase());
						set(SESSION_EXPIRES_KEY, data.sessionExpires || new Date(Date.now() + DAYS_30).toISOString());
					} else if (!isLogin && data && data.authRequired) {
						clearLogin();
						showSignInNotice('Your sign-in has expired. Please sign in again.');
					}
					return res;
				}, function () { return res; });
			}
			return res;
		});
	};
})();

// Staging marker: a small fixed label on every page, so the staging copy is
// never mistaken for the live site.
(function stagingBadge() {
	if (!window.IS_STAGING_SITE) return;
	var add = function () {
		if (document.getElementById('staging-site-badge')) return;
		var badge = document.createElement('div');
		badge.id = 'staging-site-badge';
		badge.textContent = 'LEGENDS STAGING — test copy';
		badge.title = 'Test copy of the cCc Legends site on the database Worker. Changes are disabled here; use the live site.';
		badge.style.cssText = [
			'position:fixed', 'left:8px', 'bottom:8px', 'z-index:2147483647',
			'background:#c62828', 'color:#fff', 'font:700 12px/1.2 Arial,sans-serif',
			'padding:6px 10px', 'border-radius:6px', 'box-shadow:0 2px 6px rgba(0,0,0,.35)',
			'letter-spacing:.5px', 'pointer-events:auto', 'opacity:.92'
		].join(';');
		document.body.appendChild(badge);
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
	else add();
})();

// Clan shield in the menu bar on every page (a link to the Dashboard): on the left of
// the bar on desktops, and next to ☰ on phones and tablets.
(function clanShield() {
	var add = function () {
		var nav = document.querySelector('nav.tab-nav');
		if (!nav || document.getElementById('clanShield')) return;
		var name = (typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG.clanName) || document.title;
		var link = document.createElement('a');
		link.id = 'clanShield';
		link.className = 'clan-shield';
		link.href = 'dashboard.html';
		link.title = name;
		var img = document.createElement('img');
		img.src = 'clan-shield.png';
		img.alt = name;
		link.appendChild(img);
		var hamburger = document.getElementById('hamburgerBtn');
		if (hamburger) hamburger.insertAdjacentElement('afterend', link);
		else nav.insertBefore(link, nav.firstChild);
		var style = document.createElement('style');
		style.textContent = 'nav.tab-nav a.clan-shield { padding: 0 !important; border: none !important; display: flex; align-items: center; flex: 0 0 auto; }'
			+ ' nav.tab-nav a.clan-shield img { height: 36px; width: auto; display: block; }'
			// Desktop: on the left of the bar, the menu links stay centred and clear of it
			+ ' @media (min-width: 1025px) and (pointer: fine), (min-width: 1401px) {'
			+ ' nav.tab-nav { padding-left: 60px !important; }'
			+ ' nav.tab-nav a.clan-shield { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); }'
			+ ' nav.tab-nav a.clan-shield img { height: 40px; }'
			+ ' }'
			// Phones and tablets: right after ☰
			+ ' @media (max-width: 1024px), (max-width: 1400px) and (pointer: coarse) {'
			+ ' nav.tab-nav a.clan-shield { margin: 0 4px; }'
			+ ' nav.tab-nav a.clan-shield img { height: 34px; }'
			+ ' }';
		document.head.appendChild(style);
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
	else add();
})();

// Chest tracker status (chesttracker-status.js, 2026-12): bottom-left on every page, when the
// chesttracker PC last counted this clan's chests and when it runs next (or that it runs now).
// The clan is found by this site's Worker (above); "names" are the clan's names in the PC's
// orchestrator.json, only used until the PC reports which database each clan uploads to.
// { off: true } hides it.
window.CHESTTRACKER_STATUS = { names: ["cCc Legends"] };
(function loadChestTrackerStatus() {
	if (window.CHESTTRACKER_STATUS && window.CHESTTRACKER_STATUS.off) return;
	var s = document.createElement('script');
	s.src = 'chesttracker-status.js';
	s.defer = true;
	(document.head || document.documentElement).appendChild(s);
})();
