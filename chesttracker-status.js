// Chest tracker status (2026-12): a small label in the bottom-left corner of every page
// saying when the chesttracker PC last counted this clan's chests, when it runs next,
// or that it is counting them right now. Loaded by config.js; the same file on every
// clan site.
//
// It asks the Worker the orchestrator syncs with (champions-db, getChestTrackerStatus:
// open to everyone, nothing secret) for this site's clan: matched on the clan's database
// Worker host (window.CLOUDFLARE_WORKER_URL), or for a PC that doesn't report that yet on
// window.CHESTTRACKER_STATUS.names (the clan's names in the PC's orchestrator.json).
// Click the label to fold it to a dot (remembered in this browser).
(function chestTrackerStatus() {
	var STATUS_URL = 'https://champions-db.ccc-hq.com/';
	var REFRESH_MS = 60000;
	var FOLD_KEY = 'chesttracker_status_folded';
	var cfg = window.CHESTTRACKER_STATUS || {};
	if (cfg.off || typeof window.fetch !== 'function') return;

	var site = '';
	try { site = new URL(String(window.CLOUDFLARE_WORKER_URL || '')).host; } catch (e) { site = ''; }
	var names = Array.isArray(cfg.names) ? cfg.names : [];
	var data = null, box = null;

	function folded() { try { return localStorage.getItem(FOLD_KEY) === '1'; } catch (e) { return false; } }
	function setFolded(v) { try { if (v) localStorage.setItem(FOLD_KEY, '1'); else localStorage.removeItem(FOLD_KEY); } catch (e) {} }

	function span(ms) {
		var min = Math.round(Math.abs(ms) / 60000);
		if (min < 1) return 'less than a minute';
		if (min < 60) return min + ' min';
		var h = Math.floor(min / 60), m = min % 60;
		if (h < 24) return h + ' h' + (m && h < 6 ? ' ' + m + ' min' : '');
		var d = Math.round(h / 24);
		return d + (d === 1 ? ' day' : ' days');
	}
	function ago(iso) { return iso ? span(Date.now() - Date.parse(iso)) + ' ago' : 'never'; }
	function inTime(iso) {
		var ms = Date.parse(iso) - Date.now();
		return ms <= 60000 ? 'any minute now' : 'in ' + span(ms);
	}
	function exact(iso) {
		if (!iso) return '—';
		var d = new Date(iso);
		return isNaN(d) ? '—' : d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
	}

	// What to show: { tone: live | ok | wait | off, text, title }
	function view() {
		var clan = data.clans[0];
		// lastRun: when this clan's chests were last counted (not when a cycle started)
		// lastRun: when this clan's chests were last counted (not when a cycle started); empty
		// until the first count the PC recorded (it does since 2026-12-03)
		var last = clan.lastRun ? 'last run ' + ago(clan.lastRun) : '';
		var next = clan.nextRun ? 'next ' + inTime(clan.nextRun) : '';
		var line = function () { return [].slice.call(arguments).filter(Boolean).join(' · '); };
		var title = 'Chest tracker — the PC that counts the clan chests.\nLast run: ' + (clan.lastRun ? exact(clan.lastRun) : 'none recorded yet') +
			(clan.lastOk === false ? ' (it did not finish: its chests may come with the next run)' : '') +
			(clan.nextRun ? '\nNext run: ' + exact(clan.nextRun) : '');
		if (clan.running) return { tone: 'live', text: 'Chest tracker is counting chests now', title: title + '\nRunning now.' };
		if (clan.queued) return { tone: 'ok', text: line('Chest tracker · counting soon (busy with another clan)', last), title: title + '\nThis run started: this clan is next in line.' };
		if (!clan.enabled) return { tone: 'off', text: line('Chest tracker off for this clan', last), title: title + '\nSwitched off for this clan for now.' };
		if (data.state === 'paused') return { tone: 'wait', text: line('Chest tracker paused', last), title: title + '\nPaused: no new runs until it is resumed.' };
		if (data.state === 'stopped' || data.state === 'no contact') return { tone: 'off', text: line('Chest tracker offline', last), title: title + '\nThe PC is not running it right now.' };
		if (clan.lastOk === false) return { tone: 'wait', text: line('Chest tracker', last ? last + ' (not finished)' : 'last run not finished', next), title: title };
		// sleeping: between runs; running: busy with another clan (this one isn't in this run)
		return { tone: data.state === 'sleeping' ? 'sleep' : 'ok', text: line(data.state === 'sleeping' ? 'Chest tracker sleeping' : 'Chest tracker', last, next),
			title: title + (data.state === 'running' ? '\nNow busy with another clan.' : data.state === 'sleeping' ? '\nSleeping until the next run.' : '') };
	}

	// green: counting now / a run going on; yellow: sleeping between runs; amber: paused or not finished; grey: off
	var COLORS = { live: '#4caf50', ok: '#66bb6a', sleep: '#fdd835', wait: '#ffb300', off: '#9e9e9e' };
	function render() {
		if (!data || !data.clans || !data.clans.length) { if (box) box.style.display = 'none'; return; }
		if (!box) {
			box = document.createElement('button');
			box.type = 'button';
			box.id = 'chesttracker-status';
			var staging = document.getElementById('staging-site-badge');
			box.style.cssText = [
				'position:fixed', 'left:8px', 'bottom:' + (staging ? '40px' : '8px'), 'z-index:2147483646',
				'display:flex', 'align-items:center', 'gap:7px', 'max-width:calc(100vw - 16px)',
				'background:rgba(28,30,34,.92)', 'color:#e8e8e8', 'border:1px solid rgba(255,255,255,.14)',
				'font:500 12px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif',
				'padding:5px 10px', 'border-radius:999px', 'box-shadow:0 2px 8px rgba(0,0,0,.3)',
				'cursor:pointer', 'opacity:.93', 'text-align:left'
			].join(';');
			box.innerHTML = '<span data-dot style="flex:none;width:8px;height:8px;border-radius:50%;"></span><span data-text style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></span>';
			box.addEventListener('click', function () { setFolded(!folded()); render(); });
			document.body.appendChild(box);
			if (!document.getElementById('chesttracker-status-style')) {
				var st = document.createElement('style');
				st.id = 'chesttracker-status-style';
				st.textContent = '@keyframes chesttrackerPulse{50%{box-shadow:0 0 0 5px rgba(76,175,80,0)}}' +
					'#chesttracker-status:focus-visible{outline:2px solid #ffb300;outline-offset:2px}' +
					'@media print{#chesttracker-status{display:none!important}}';
				document.head.appendChild(st);
			}
		}
		var v = view(), small = folded();
		var dot = box.querySelector('[data-dot]'), text = box.querySelector('[data-text]');
		dot.style.background = COLORS[v.tone];
		dot.style.boxShadow = v.tone === 'live' ? '0 0 0 3px rgba(76,175,80,.35)' : 'none';
		dot.style.animation = v.tone === 'live' ? 'chesttrackerPulse 1.6s ease-in-out infinite' : 'none';
		text.textContent = v.text;
		text.style.display = small ? 'none' : '';
		box.style.padding = small ? '7px' : '5px 10px';
		box.title = v.text + '\n\n' + v.title + '\n\n(click to ' + (small ? 'show' : 'fold') + ')';
		box.setAttribute('aria-label', v.text);
		box.style.display = 'flex';
	}

	function load() {
		if (document.hidden) return;
		window.fetch(STATUS_URL, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'getChestTrackerStatus', site: site, names: names })
		}).then(function (r) { return r.ok ? r.json() : null; })
			.then(function (r) { if (r && r.success) { data = r; render(); } })
			.catch(function () { /* offline or an older Worker: show nothing */ });
	}

	function start() {
		load();
		setInterval(load, REFRESH_MS);
		setInterval(function () { if (data) render(); }, 20000);   // keep "x min ago" current between loads
		document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
	}
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
	else start();
})();
