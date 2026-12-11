/**
 * Returning members and Member Transfers (Members page, superiors only).
 * The same file is used on the Champions, Legends and Masters sites — keep the
 * three copies identical. Talks to the database Worker directly with
 * { action: ... } (config.js adds the sign-in pass).
 *
 *  ReturningMember  ➕ Add Member → "Returning member": pick someone from the
 *                   Former Members list and restore them (their login comes
 *                   along; under a new name their history is renamed to it).
 *                   In "New member" mode a name that looks like a former
 *                   member's shows a hint, and adding a name a former member
 *                   had asks first whether it is the same person (confirmNew).
 *  LinkFormer       🔗 Link Former Members tab: link one or more Former
 *                   Members entries to a current member (someone who came
 *                   back, maybe more than once, and was added as new); their
 *                   history then counts for that member.
 *  MemberTransfers  🔁 Member Transfers tab, in four sub-tabs: Inbox (answer the
 *                   other clans' requests), New request (ask another cCc clan
 *                   for a player's profile or transfer), Sent (our requests:
 *                   view / print a received profile and copy its troop and hero
 *                   levels and captain history into our records) and Profile
 *                   lookup. Profiles open right below what they belong to.
 */
(function () {
  'use strict';

  var post = function (body) {
    return fetch(window.GAS_WEB_APP_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  };
  var esc = function (t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; };
  var $ = function (id) { return document.getElementById(id); };
  var today = function () { return new Date().toISOString().slice(0, 10); };
  var setStatus = function (el, msg, ok) {
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'status' + (msg ? (ok === true ? ' ok' : ok === false ? ' err' : '') : '');
    el.style.display = msg ? '' : 'none';
  };
  var fmtDate = function (v) {
    if (!v) return '';
    var s = String(v);
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) return s;
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var d = (+m[3]) + ' ' + months[+m[2] - 1] + ' ' + m[1];
    return /T/.test(s) && m[4] && !(m[4] === '00' && m[5] === '00') ? d + ' ' + m[4] + ':' + m[5] + ' UTC' : d;
  };
  var muted = 'color:var(--text-muted, #b0b0b0);';
  var box = 'border:1px solid var(--border, #444);border-radius:8px;padding:10px;';
  var cell = 'padding:5px 8px;text-align:left;border-bottom:1px solid var(--border, #444);vertical-align:top;';
  var secondaryBtn = 'btn btn-secondary secondary';

  // Names compared loosely: case, accents, spaces and symbols ignored.
  function key(name) {
    return String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  function distance(a, b) {
    if (Math.abs(a.length - b.length) > 3) return 99;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  /** How much a typed name looks like a former member (0 = not at all). */
  function likeness(typed, member) {
    var t = key(typed);
    if (!t) return 0;
    var best = 0;
    [member.name].concat(member.previousNames || []).forEach(function (n) {
      var k = key(n);
      if (!k) return;
      var s = 0;
      if (k === t) s = 100;
      else if (t.length >= 3 && (k.indexOf(t) !== -1 || t.indexOf(k) !== -1)) s = 80;
      else {
        var d = distance(t, k);
        if (d <= 2 && Math.min(t.length, k.length) >= 4) s = 70 - d * 10;
        else if (t.length >= 4 && k.slice(0, 4) === t.slice(0, 4)) s = 40;
      }
      if (s > best) best = s;
    });
    return best;
  }

  // ===========================================================================
  // Returning members

  var RM = { former: null, loading: null, selected: null, opts: {} };

  function loadFormer(force) {
    if (RM.former && !force) return Promise.resolve(RM.former);
    if (RM.loading && !force) return RM.loading;
    RM.loading = post({ action: 'getFormerMembers' }).then(function (r) {
      RM.loading = null;
      if (!r || !r.success) throw new Error((r && (r.message || r.error)) || 'Could not load the Former Members list.');
      RM.former = r.members || [];
      RM.returns = r.returns || [];
      return RM.former;
    }).catch(function (e) { RM.loading = null; throw e; });
    return RM.loading;
  }

  function formerLabel(m) {
    var bits = [];
    if (m.joinDate || m.endDate) bits.push((fmtDate(m.joinDate) || '?') + ' → ' + (fmtDate(m.endDate) || '?'));
    if (m.reason) bits.push(m.reason);
    return bits.join(' · ');
  }

  function renderReturning() {
    var c = $(RM.opts.container);
    if (!c) return;
    c.innerHTML = ''
      + '<p style="' + muted + 'font-size:13px;margin:0 0 10px;text-align:left;">Pick the player from the Former Members list. Their linked login comes back, their join date becomes the date they came back, and their earlier membership is kept. '
      + 'Changed their name? Enter the name they use now: all their history (chests, troops, heroes, events, warnings, …) moves to it. '
      + 'Already added them as a new member? Enter that member\'s name to link the old history to them.</p>'
      + '<div class="form-grid" style="grid-template-columns:1fr;"><div><label for="rmSearch">Search former members</label>'
      + '<input type="text" id="rmSearch" placeholder="🔍 Name, old name, reason or e-mail…"></div></div>'
      + '<div id="rmList" style="' + box + 'max-height:40vh;overflow-y:auto;text-align:left;margin-bottom:12px;"><span style="' + muted + '">Loading…</span></div>'
      + '<div id="rmChosen" style="display:none;">'
      + '<div class="form-grid" style="grid-template-columns:1fr 1fr;">'
      + '<div><label for="rmName">Name they use now</label><input type="text" id="rmName"><div class="note" id="rmNameNote"></div></div>'
      + '<div><label for="rmDate">Date they came back</label><input type="date" id="rmDate"><div class="note">Their join date from now on (period targets count from here)</div></div>'
      + '</div>'
      + '<button class="btn" id="rmRestore">↩️ Restore member</button>'
      + '</div>'
      + '<div id="rmStatus" class="status" style="display:none;"></div>';
    $('rmDate').value = today();
    $('rmSearch').addEventListener('input', drawList);
    $('rmName').addEventListener('input', nameNote);
    $('rmRestore').addEventListener('click', restore);
    loadFormer().then(drawList).catch(function (e) { $('rmList').innerHTML = '<span style="color:#e57373;">' + esc(e.message) + '</span>'; });
  }

  function drawList() {
    var list = $('rmList');
    if (!list || !RM.former) return;
    var q = ($('rmSearch').value || '').trim();
    var rows = RM.former.map(function (m) {
      var text = [m.name, (m.previousNames || []).join(' '), m.reason, m.googleAccount].join(' ').toLowerCase();
      return { m: m, score: q ? Math.max(likeness(q, m), text.indexOf(q.toLowerCase()) !== -1 ? 60 : 0) : 1 };
    }).filter(function (r) { return r.score > 0; });
    rows.sort(function (a, b) { return b.score - a.score || String(b.m.endDate).localeCompare(String(a.m.endDate)); });
    if (!RM.former.length) { list.innerHTML = '<span style="' + muted + '">The Former Members list is empty.</span>'; return; }
    if (!rows.length) { list.innerHTML = '<span style="' + muted + '">No former member matches "' + esc(q) + '".</span>'; return; }
    list.innerHTML = rows.slice(0, 200).map(function (r) {
      var m = r.m, sel = RM.selected && RM.selected.row === m.row;
      return '<label style="display:flex;gap:8px;align-items:flex-start;padding:6px 4px;cursor:pointer;border-bottom:1px solid var(--border, #333);' + (sel ? 'background:rgba(127,127,127,0.18);' : '') + '">'
        + '<input type="radio" name="rmPick" value="' + m.row + '"' + (sel ? ' checked' : '') + ' style="margin-top:3px;width:auto;">'
        + '<span><b>' + esc(m.name) + '</b>' + (q && r.score >= 50 ? ' <span style="font-size:11px;color:#81c784;">likely match</span>' : '')
        + (m.previousNames && m.previousNames.length ? ' <span style="font-size:12px;' + muted + '">(before: ' + esc(m.previousNames.join(', ')) + ')</span>' : '')
        + '<br><span style="font-size:12px;' + muted + '">' + esc(formerLabel(m)) + (m.googleAccount ? ' · 🔐 ' + esc(m.googleAccount) : '') + '</span></span></label>';
    }).join('') + (rows.length > 200 ? '<div style="' + muted + 'padding:6px;">Showing 200 of ' + rows.length + ' — search to narrow down.</div>' : '');
    list.querySelectorAll('input[name="rmPick"]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        RM.selected = RM.former.find(function (m) { return String(m.row) === inp.value; }) || null;
        if (RM.selected) {
          $('rmChosen').style.display = '';
          $('rmName').value = RM.selected.name;
          nameNote();
        }
        drawList();
      });
    });
  }

  function currentMembers() {
    try { return (RM.opts.currentMembers && RM.opts.currentMembers()) || []; } catch (e) { return []; }
  }

  function nameNote() {
    var note = $('rmNameNote');
    if (!note || !RM.selected) return;
    var name = $('rmName').value.trim();
    var existing = currentMembers().find(function (n) { return String(n).trim().toLowerCase() === name.toLowerCase(); });
    if (!name) note.textContent = '';
    else if (existing) note.textContent = '🔗 "' + existing + '" is already a member: the old history of "' + RM.selected.name + '" will be linked to them (they keep their join date).';
    else if (name.toLowerCase() !== RM.selected.name.toLowerCase()) note.textContent = '✏️ History of "' + RM.selected.name + '" will be renamed to "' + name + '".';
    else note.textContent = 'Comes back under the same name.';
  }

  function restore() {
    var st = $('rmStatus');
    var m = RM.selected;
    if (!m) { setStatus(st, 'Pick the former member first.', false); return; }
    var name = $('rmName').value.trim();
    var joinDate = $('rmDate').value || today();
    if (!name) { setStatus(st, 'Enter the name they use now.', false); return; }
    var msg = 'Restore "' + m.name + '"' + (name !== m.name ? ' as "' + name + '"' : '') + ' (came back ' + joinDate + ')?';
    if (!confirm(msg)) return;
    setStatus(st, 'Restoring…');
    $('rmRestore').disabled = true;
    post({ action: 'restoreMember', formerRow: m.row, formerName: m.name, name: name, joinDate: joinDate }).then(function (r) {
      $('rmRestore').disabled = false;
      setStatus(st, (r && (r.message || r.error)) || 'Failed.', !!(r && r.success && !r.warning));
      if (r && r.success) {
        RM.selected = null;
        $('rmChosen').style.display = 'none';
        RM.former = RM.former.filter(function (x) { return x.row !== m.row; }).map(function (x) { return x.row > m.row ? Object.assign({}, x, { row: x.row - 1 }) : x; });
        drawList();
        loadFormer(true).then(drawList).catch(function () {});
        if (RM.opts.onDone) RM.opts.onDone(r);
      }
    }).catch(function (e) { $('rmRestore').disabled = false; setStatus(st, 'Error: ' + e.message, false); });
  }

  /** "New member" mode: a hint when the typed name looks like a former member's. */
  function hintFor(name) {
    var hint = $(RM.opts.hint);
    if (!hint) return;
    if (!name || !name.trim() || !RM.former) { hint.style.display = 'none'; hint.innerHTML = ''; return; }
    var best = RM.former.map(function (m) { return { m: m, s: likeness(name, m) }; })
      .filter(function (x) { return x.s >= 50; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3);
    if (!best.length) { hint.style.display = 'none'; hint.innerHTML = ''; return; }
    hint.style.display = '';
    hint.innerHTML = '💡 Was this player here before? ' + best.map(function (x) {
      return '<b>' + esc(x.m.name) + '</b> <span style="' + muted + '">(' + esc(formerLabel(x.m)) + ')</span>';
    }).join(', ') + ' — <a href="#" id="rmHintSwitch">add as a returning member</a> to keep their history.';
    $('rmHintSwitch').addEventListener('click', function (e) {
      e.preventDefault();
      window.ReturningMember.setMode('returning');
      var s = $('rmSearch');
      if (s) { s.value = name.trim(); drawList(); }
    });
  }

  /** Former members who had exactly this name (case, accents, spaces and symbols ignored), also as an old name. */
  function sameName(name) {
    var t = key(name);
    if (!t || !RM.former) return [];
    return RM.former.filter(function (m) {
      return [m.name].concat(m.previousNames || []).some(function (n) { return key(n) === t; });
    }).sort(function (a, b) { return String(b.endDate || '').localeCompare(String(a.endDate || '')); });
  }

  /** The question before adding a new member who has a former member's name: resolves 'returning', 'new' or 'cancel'. */
  function askSamePerson(name, matches) {
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:100001;display:flex;align-items:center;justify-content:center;padding:16px;';
      var who = matches.map(function (m) {
        var label = formerLabel(m);
        return '<li><b>' + esc(m.name) + '</b>' + (label ? ' <span style="' + muted + '">(' + esc(label) + ')</span>' : '') + '</li>';
      }).join('');
      overlay.innerHTML = '<div id="sameNameDialog" role="dialog" aria-modal="true" style="background:var(--bg-card, #2b2622);color:var(--text, #f3f3f3);' + box
        + 'max-width:480px;width:100%;padding:18px;text-align:left;box-shadow:0 8px 24px rgba(0,0,0,.4);">'
        + '<h3 style="margin:0 0 10px;">Was ' + esc(name) + ' here before?</h3>'
        + '<p style="margin:0 0 6px;">The Former Members list has a player with this name:</p>'
        + '<ul style="margin:0 0 10px;padding-left:20px;">' + who + '</ul>'
        + '<p style="' + muted + 'font-size:13px;margin:0 0 14px;">Same person: add them as a returning member, so their earlier history (warnings, chests, events, …) stays theirs. '
        + 'Someone else: add them as a new member; the earlier player\'s history then never counts for them.</p>'
        + '<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">'
        + '<button type="button" class="' + secondaryBtn + '" data-answer="cancel">Cancel</button>'
        + '<button type="button" class="' + secondaryBtn + '" data-answer="new">🆕 Someone else — add as new</button>'
        + '<button type="button" class="btn" data-answer="returning">↩️ Same person — returning member</button>'
        + '</div></div>';
      var done = function (answer) { document.removeEventListener('keydown', onKey); overlay.remove(); resolve(answer); };
      var onKey = function (e) { if (e.key === 'Escape') done('cancel'); };
      overlay.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-answer]') : null;
        if (b) done(b.getAttribute('data-answer'));
        else if (e.target === overlay) done('cancel');
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
    });
  }

  /** Opens "Returning member" with the former member picked (or searched for, when there are several). */
  function openReturning(name, matches) {
    window.ReturningMember.setMode('returning');
    var pick = function () {
      var s = $('rmSearch');
      if (s) { s.value = matches.length === 1 ? matches[0].name : name.trim(); drawList(); }
      if (matches.length === 1) {
        var inp = document.querySelector('input[name="rmPick"][value="' + String(matches[0].row).replace(/"/g, '') + '"]');
        if (inp) { inp.checked = true; inp.dispatchEvent(new Event('change')); }
        var n = $('rmName');
        if (n) { n.value = name.trim(); n.dispatchEvent(new Event('input')); }
      }
    };
    loadFormer().then(pick).catch(function () {});
  }

  window.ReturningMember = {
    /**
     * Before adding `name` as a new member: when a former member had that name, asks whether
     * it is the same person. Resolves true to go on adding them as new; false when the superior
     * chose "same person" (Returning member opens with them picked) or cancelled. When the
     * Former Members list can't be loaded the add goes on as before.
     */
    confirmNew: function (name) {
      return loadFormer().then(function () {
        var matches = sameName(name);
        if (!matches.length) return true;
        return askSamePerson(String(name).trim(), matches).then(function (answer) {
          if (answer === 'returning') openReturning(name, matches);
          return answer === 'new';
        });
      }, function () { return true; });
    },
    /**
     * opts: { container, newForm, hint, nameInput, modeName, currentMembers(), onDone(result) }
     * (element ids; modeName = the name of the two mode radio buttons)
     */
    init: function (opts) {
      RM.opts = opts || {};
      document.querySelectorAll('input[name="' + RM.opts.modeName + '"]').forEach(function (r) {
        r.addEventListener('change', function () { if (r.checked) window.ReturningMember.setMode(r.value); });
      });
      var input = $(RM.opts.nameInput);
      if (input) {
        var t = null;
        input.addEventListener('focus', function () { loadFormer().catch(function () {}); });
        input.addEventListener('input', function () {
          clearTimeout(t);
          t = setTimeout(function () { loadFormer().then(function () { hintFor(input.value); }).catch(function () {}); }, 250);
        });
      }
    },
    setMode: function (mode) {
      var returning = mode === 'returning';
      document.querySelectorAll('input[name="' + RM.opts.modeName + '"]').forEach(function (r) { r.checked = r.value === (returning ? 'returning' : 'new'); });
      var nf = $(RM.opts.newForm), rc = $(RM.opts.container);
      if (nf) nf.style.display = returning ? 'none' : '';
      if (rc) {
        rc.style.display = returning ? '' : 'none';
        if (returning && !rc.innerHTML) renderReturning();
        else if (returning) loadFormer().then(drawList).catch(function () {});
      }
    },
    reload: function () { RM.former = null; if ($('rmList')) loadFormer(true).then(drawList).catch(function () {}); },
  };

  // ===========================================================================
  // Link Former Members

  var LF = { opts: {}, picked: {} };

  function renderLink() {
    var c = $(LF.opts.container);
    if (!c) return;
    var members = currentMembersOf(LF.opts).slice().sort(function (a, b) { return String(a).localeCompare(String(b)); });
    c.innerHTML = ''
      + '<div class="form-grid" style="grid-template-columns:1fr 1fr;">'
      + '<div><label for="lfMember">Current member</label><select id="lfMember"><option value="">— pick —</option>'
      + members.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('') + '</select></div>'
      + '<div><label for="lfSearch">Search former members</label><input type="text" id="lfSearch" placeholder="🔍 Name, old name, reason or e-mail…"></div>'
      + '</div>'
      + '<div id="lfList" style="' + box + 'max-height:40vh;overflow-y:auto;text-align:left;margin-bottom:12px;"><span style="' + muted + '">Loading…</span></div>'
      + '<button class="btn" id="lfLink">🔗 Link selected</button>'
      + '<div id="lfStatus" class="status" style="display:none;"></div>'
      + '<h4 style="margin:22px 0 6px;text-align:left;">Earlier memberships already linked</h4>'
      + '<div id="lfDone"></div>';
    $('lfMember').addEventListener('change', function () { LF.picked = {}; drawLinkList(); });
    $('lfSearch').addEventListener('input', drawLinkList);
    $('lfLink').addEventListener('click', link);
    loadFormer().then(function () { drawLinkList(); drawLinked(); })
      .catch(function (e) { $('lfList').innerHTML = '<span style="color:#e57373;">' + esc(e.message) + '</span>'; });
  }

  function currentMembersOf(opts) {
    try { return (opts.currentMembers && opts.currentMembers()) || []; } catch (e) { return []; }
  }

  function drawLinkList() {
    var list = $('lfList');
    if (!list || !RM.former) return;
    var member = $('lfMember').value;
    var q = ($('lfSearch').value || '').trim();
    var n = Object.keys(LF.picked).length;
    $('lfLink').textContent = n ? '🔗 Link ' + n + ' selected to ' + (member || '…') : '🔗 Link selected';
    var rows = RM.former.map(function (m) {
      var text = [m.name, (m.previousNames || []).join(' '), m.reason, m.googleAccount].join(' ').toLowerCase();
      var like = member ? likeness(member, m) : 0;
      return { m: m, like: like, show: !q || likeness(q, m) > 0 || text.indexOf(q.toLowerCase()) !== -1 };
    }).filter(function (r) { return r.show; });
    rows.sort(function (a, b) { return b.like - a.like || String(b.m.endDate).localeCompare(String(a.m.endDate)); });
    if (!RM.former.length) { list.innerHTML = '<span style="' + muted + '">The Former Members list is empty.</span>'; return; }
    if (!rows.length) { list.innerHTML = '<span style="' + muted + '">No former member matches "' + esc(q) + '".</span>'; return; }
    list.innerHTML = (member ? '' : '<div style="' + muted + 'padding:4px 4px 8px;">Pick the current member first: likely matches then come to the top.</div>')
      + rows.slice(0, 300).map(function (r) {
        var m = r.m, on = !!LF.picked[m.row];
        return '<label style="display:flex;gap:8px;align-items:flex-start;padding:6px 4px;cursor:pointer;border-bottom:1px solid var(--border, #333);' + (on ? 'background:rgba(127,127,127,0.18);' : '') + '">'
          + '<input type="checkbox" data-lf-row="' + m.row + '"' + (on ? ' checked' : '') + ' style="margin-top:3px;width:auto;">'
          + '<span><b>' + esc(m.name) + '</b>' + (r.like >= 50 ? ' <span style="font-size:11px;color:#81c784;">likely match</span>' : '')
          + (m.previousNames && m.previousNames.length ? ' <span style="font-size:12px;' + muted + '">(before: ' + esc(m.previousNames.join(', ')) + ')</span>' : '')
          + '<br><span style="font-size:12px;' + muted + '">' + esc(formerLabel(m)) + (m.googleAccount ? ' · 🔐 ' + esc(m.googleAccount) : '') + '</span></span></label>';
      }).join('') + (rows.length > 300 ? '<div style="' + muted + 'padding:6px;">Showing 300 of ' + rows.length + ' — search to narrow down.</div>' : '');
    list.querySelectorAll('input[data-lf-row]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var row = Number(cb.getAttribute('data-lf-row'));
        if (cb.checked) LF.picked[row] = RM.former.find(function (m) { return m.row === row; });
        else delete LF.picked[row];
        drawLinkList();
      });
    });
  }

  function drawLinked() {
    var el = $('lfDone');
    if (!el) return;
    var rows = RM.returns || [];
    if (!rows.length) { el.innerHTML = '<p style="' + muted + 'text-align:left;">None yet.</p>'; return; }
    el.innerHTML = '<div style="overflow-x:auto;max-height:40vh;"><table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr>'
      + ['Member', 'Earlier as', 'Was here', 'Reason', 'How', 'By'].map(function (h) { return '<th style="' + cell + '">' + h + '</th>'; }).join('')
      + '</tr></thead><tbody>' + rows.map(function (r) {
        return '<tr><td style="' + cell + '"><b>' + esc(r.member_name) + '</b></td><td style="' + cell + '">' + esc(r.former_name) + '</td>'
          + '<td style="' + cell + '">' + esc(fmtDate(r.first_join) || '?') + ' → ' + esc(fmtDate(r.left_date) || '?') + '</td>'
          + '<td style="' + cell + '">' + esc(r.left_reason || '') + '</td>'
          + '<td style="' + cell + '">' + (Number(r.linked_to_existing) ? '🔗 linked' : '↩️ came back ' + esc(fmtDate(r.rejoined))) + '</td>'
          + '<td style="' + cell + '">' + esc(r.restored_by || '') + '<br><span style="' + muted + '">' + esc(fmtDate(r.restored_at)) + '</span></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function link() {
    var st = $('lfStatus');
    var member = $('lfMember').value;
    var picked = Object.keys(LF.picked).map(function (k) { return LF.picked[k]; }).filter(Boolean);
    if (!member) { setStatus(st, 'Pick the current member.', false); return; }
    if (!picked.length) { setStatus(st, 'Tick at least one former member.', false); return; }
    var names = picked.map(function (m) { return '"' + m.name + '" (' + formerLabel(m) + ')'; }).join('\n');
    if (!confirm('Link to "' + member + '":\n' + names + '\n\nTheir history (chests, troops, heroes, events, warnings, …) will count for "' + member + '" and they leave the Former Members list. Continue?')) return;
    setStatus(st, 'Linking…');
    $('lfLink').disabled = true;
    post({ action: 'linkFormerMembers', memberName: member, formers: picked.map(function (m) { return { row: m.row, name: m.name }; }) }).then(function (r) {
      $('lfLink').disabled = false;
      setStatus(st, (r && (r.message || r.error)) || 'Failed.', !!(r && r.success));
      LF.picked = {};
      loadFormer(true).then(function () { drawLinkList(); drawLinked(); }).catch(function () {});
      if (r && r.linked && LF.opts.onDone) LF.opts.onDone(r);
    }).catch(function (e) { $('lfLink').disabled = false; setStatus(st, 'Error: ' + e.message, false); });
  }

  window.LinkFormer = {
    /** opts: { container, currentMembers(), onDone(result) } */
    init: function (opts) { LF.opts = opts || {}; },
    load: function () {
      var c = $(LF.opts.container);
      if (!c) return;
      if (!c.innerHTML) renderLink();
      else {
        // the member list may have changed since the tab was drawn
        var sel = $('lfMember'), keep = sel ? sel.value : '';
        renderLink();
        if (keep) { $('lfMember').value = keep; }
      }
    },
  };

  // ===========================================================================
  // Member Transfers: four sub-tabs (Inbox, New request, Sent, Profile lookup).
  // Requests are one-line rows that open on click; a profile is always shown
  // right below what it belongs to (no pop-up).

  var MT = { data: null, container: null, open: {}, rows: {}, sub: 'inbox', badge: null, wired: false };

  function injectStyles() {
    if (document.getElementById('mtStyles')) return;
    // Light or dark site? Judged from the page's text colour (dark text = light theme).
    var light = false;
    try {
      var m = getComputedStyle(MT.container || document.body).color.match(/\d+(\.\d+)?/g);
      if (m) light = (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) / 255 < 0.5;
    } catch (e) {}
    var s = document.createElement('style');
    s.id = 'mtStyles';
    s.textContent = ''
      + ':root{' + (light
        ? '--mt-warn:#8a5300;--mt-warnline:#e6a418;--mt-ok:#2e7d32;--mt-err:#c62828;--mt-surface:rgba(0,0,0,.03);--mt-hover:rgba(0,0,0,.06);'
        : '--mt-warn:#ffb300;--mt-warnline:#ffb300;--mt-ok:#81c784;--mt-err:#e57373;--mt-surface:rgba(255,255,255,.04);--mt-hover:rgba(255,255,255,.07);') + '}'
      + '.mt-subtabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 16px;padding-bottom:10px;border-bottom:2px solid var(--border,#444);}'
      + '.mt-sub{padding:8px 14px;border:1px solid var(--border,#444);background:transparent;color:inherit;border-radius:999px;font-weight:600;font-size:13px;cursor:pointer;}'
      + '.mt-sub:hover{border-color:var(--primary,#ffb300);}'
      + '.mt-sub.active{background:var(--primary,#ffb300);border-color:var(--primary,#ffb300);color:#fff;}'
      + '.mt-pill{display:inline-block;min-width:18px;padding:0 6px;margin-left:4px;border-radius:9px;background:#ffb300;color:#222;font-size:11px;font-weight:700;text-align:center;}'
      + '.mt-sub.active .mt-pill{background:rgba(0,0,0,.28);color:#fff;}'
      + '.mt-view{display:none;}.mt-view.active{display:block;}'
      + '.mt-grp{display:flex;align-items:center;gap:8px;margin:18px 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-muted,#b9b0be);text-align:left;}'
      + '.mt-grp:first-child{margin-top:0;}.mt-grp:after{content:"";flex:1;height:1px;background:var(--border,#444);}'
      + '.mt-grp.todo{color:var(--mt-warn);}'
      + '.mt-req{border:1px solid var(--border,#444);border-radius:10px;margin-bottom:8px;background:var(--mt-surface);overflow:hidden;text-align:left;}'
      + '.mt-req.todo{border-left:4px solid var(--mt-warnline);}'
      + '.mt-head{display:grid;grid-template-columns:20px 1.2fr 1.4fr auto;gap:10px;align-items:center;padding:10px 12px;cursor:pointer;}'
      + '.mt-head:hover{background:var(--mt-hover);}'
      + '.mt-caret{transition:transform .15s;color:var(--text-muted,#b9b0be);font-size:11px;}.mt-req.open .mt-caret{transform:rotate(90deg);}'
      + '.mt-body{display:none;padding:4px 14px 14px 42px;border-top:1px solid var(--border,#444);}.mt-req.open .mt-body{display:block;}'
      + '.mt-tag{font-size:12px;color:var(--mt-warn);margin-left:6px;}'
      + '.mt-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;}'
      + '.mt-move{border:1px solid var(--mt-warnline);background:rgba(255,179,0,.08);border-radius:8px;padding:10px;margin:6px 0 12px;font-size:13px;text-align:left;}'
      + '.mt-move label{display:flex;gap:8px;align-items:center;text-transform:none;font-size:13px;font-weight:600;color:inherit;margin:0;}'
      + '.mt-move input{width:auto;margin:0;}'
      + '.mt-hist>summary{cursor:pointer;font-weight:600;color:var(--text-muted,#b9b0be);padding:6px 0;text-align:left;}'
      + '@media(max-width:700px){.mt-head{grid-template-columns:20px 1fr auto;}.mt-c3{display:none;}.mt-body{padding-left:14px;}}';
    document.head.appendChild(s);
  }

  function statusChip(s) {
    var c = { waiting: '#b58200', approved: '#43a047', declined: '#e53935' }[s] || '#888';
    var t = { waiting: '⏳ waiting', approved: '✅ approved', declined: '⛔ declined' }[s] || s;
    return '<span style="display:inline-block;padding:1px 8px;border-radius:10px;font-size:12px;font-weight:600;color:#fff;background:' + c + ';white-space:nowrap;">' + t + '</span>';
  }
  var todoChip = function (t) { return '<span style="display:inline-block;padding:0 8px;border-radius:10px;font-size:12px;font-weight:600;border:1px solid var(--mt-warnline);color:var(--mt-warn);white-space:nowrap;margin-right:4px;">' + t + '</span>'; };
  var pill = function (n) { return n ? '<span class="mt-pill">' + n + '</span>' : ''; };
  var small = function (t, extra) { return '<div style="font-size:12px;' + (extra || muted) + 'margin-top:6px;">' + t + '</div>'; };

  function memberOptions(list, filter) {
    return list.filter(filter || function () { return true; }).map(function (m) {
      return '<option value="' + esc(m.name) + '">' + esc(m.name) + (m.status === 'former' ? ' (former)' : '') + '</option>';
    }).join('');
  }

  /** One collapsed row: a summary line that opens the details on click. */
  function reqRow(id, cls, left, middle, right, body) {
    return '<div class="mt-req' + (cls ? ' ' + cls : '') + (MT.rows[id] ? ' open' : '') + '" data-mt-req="' + esc(id) + '">'
      + '<div class="mt-head" data-mt-toggle="' + esc(id) + '"><span class="mt-caret">▶</span>'
      + '<div>' + left + '</div><div class="mt-c3" style="font-size:12px;' + muted + '">' + middle + '</div><div>' + right + '</div></div>'
      + '<div class="mt-body">' + body + '</div></div>';
  }

  function incomingRow(r, d) {
    var waiting = r.status === 'waiting';
    var body = '';
    if (waiting) {
      var guess = d.members.map(function (m) { return { m: m, s: likeness(r.playerName, { name: m.name }) }; }).sort(function (a, b) { return b.s - a.s; })[0];
      body += '<div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin:10px 0 0;">'
        + '<div><label>Which of our members?</label><select data-mt-member="' + esc(r.id) + '" data-mt-guess="' + esc(guess && guess.s >= 50 ? guess.m.name : '') + '"><option value="">— pick —</option>' + memberOptions(d.members) + '</select>'
        + (guess && guess.s >= 50 ? '<div class="note" style="color:var(--mt-ok);">Likely match picked, change it if it is wrong</div>' : '') + '</div>'
        + '<div><label>Note (optional)</label><input type="text" data-mt-note="' + esc(r.id) + '" placeholder="Shown to them"></div></div>'
        + (r.move ? '<div style="font-size:12px;color:var(--mt-warn);text-align:left;">Approving removes this member here: end date ' + esc(r.transferDate) + ', reason "Transferred to ' + esc(r.otherClan) + '". A former member stays as is.</div>' : '')
        + '<div class="mt-actions"><button class="' + secondaryBtn + '" data-mt-preview="' + esc(r.id) + '">👁️ Preview</button>'
        + '<button class="btn" data-mt-approve="' + esc(r.id) + '">✅ Approve</button>'
        + '<button class="btn danger" data-mt-decline="' + esc(r.id) + '" style="background:#c62828;color:#fff;">⛔ Decline</button></div>'
        + '<div class="status" data-mt-rowstatus="' + esc(r.id) + '" style="display:none;"></div>'
        + '<div data-mt-previewbox="' + esc(r.id) + '"></div>';
    } else {
      body += small((r.matchedMember ? 'Matched as <b>' + esc(r.matchedMember) + '</b>. ' : '')
        + (r.answeredBy ? 'Answered by ' + esc(r.answeredBy) + ', ' + esc(fmtDate(r.answeredAt)) + '. ' : '')
        + (r.answerNote ? '“' + esc(r.answerNote) + '” ' : '') + (r.moveResult ? esc(r.moveResult) : ''));
    }
    if (r.note) body += small('Their note: “' + esc(r.note) + '”');
    return reqRow(r.id, waiting ? 'todo' : '',
      '<b>' + esc(r.playerName) + '</b>' + (r.move ? '<span class="mt-tag">🔁 transfer ' + esc(r.transferDate) + '</span>' : ''),
      esc(r.otherClan) + ' · asked ' + esc(fmtDate(r.requestedAt)) + (r.requestedBy ? ' by ' + esc(r.requestedBy) : ''),
      statusChip(r.status), body);
  }

  /** A received profile, with the copy-levels box and print button, shown inside its row. */
  function receivedHtml(r, d) {
    return '<div style="margin-top:10px;">' + profileHtml(r.profile)
      + '<div style="margin-top:10px;' + box + '"><b>Copy the latest troop and hero levels and the captain history into our records</b>'
      + (r.levelsCopiedAt ? ' <span style="font-size:12px;' + muted + '">(copied before, ' + esc(fmtDate(r.levelsCopiedAt)) + ')</span>' : '')
      + '<div class="form-grid" style="grid-template-columns:2fr 1fr;margin:8px 0 0;align-items:end;"><div><label>For our member</label><select data-mt-copyto="' + esc(r.id) + '"><option value="">— pick —</option>'
      + memberOptions(d.members, function (m) { return m.status === 'current'; }) + '</select></div>'
      + '<div><button class="btn" data-mt-copy="' + esc(r.id) + '">⬇️ Copy levels</button></div></div>'
      + '<div class="status" data-mt-rowstatus="' + esc(r.id) + '" style="display:none;"></div></div>'
      + '<button class="' + secondaryBtn + '" style="margin-top:10px;" data-mt-print="' + esc(r.id) + '">🖨️ Print / save as PDF</button></div>';
  }

  /** Which group an outgoing request belongs to: 'todo' (we have to act), 'waiting' (their answer) or 'done'. */
  function outgoingGroup(r) {
    if (r.profile && !r.levelsCopiedAt && !r.move) return 'todo';
    if (r.move && r.moveResult && !r.moveDoneAt) return 'todo';
    return r.status === 'waiting' ? 'waiting' : 'done';
  }

  function outgoingRow(r, d) {
    var g = outgoingGroup(r);
    var stuck = r.move && r.moveResult && !r.moveDoneAt;
    var info = 'Asked ' + esc(fmtDate(r.requestedAt)) + (r.requestedBy ? ' by ' + esc(r.requestedBy) : '') + (r.note ? ' · “' + esc(r.note) + '”' : '')
      + (r.answeredAt ? ' · answered ' + esc(fmtDate(r.answeredAt)) + (r.answeredBy ? ' by ' + esc(r.answeredBy) : '') : '')
      + (r.answerNote ? ' · “' + esc(r.answerNote) + '”' : '');
    var body = small(info);
    if (r.move) {
      body += small('🔁 Transfer: joins as "' + esc(r.nameHere || r.playerName) + '" on ' + esc(r.transferDate), 'color:var(--mt-warn);');
      if (r.moveResult) body += small((r.moveDoneAt ? '✅ ' : '⚠️ ') + esc(r.moveResult) + (r.moveDoneAt ? '' : ' (tried again when this page is opened)'), r.moveDoneAt ? muted : 'color:var(--mt-err);');
    }
    if (g === 'todo' && r.profile && !r.levelsCopiedAt && !r.move) {
      body += small('Next step: click <b>👁️ View profile</b>, pick our member under <b>For our member</b> and click <b>⬇️ Copy levels</b>. That adds their troop and hero levels and their captain history to our records.');
    }
    body += '<div class="mt-actions">' + (r.profile ? '<button class="btn" data-mt-view="' + esc(r.id) + '">' + (MT.open[r.id] ? '🔼 Hide profile' : '👁️ View profile') + '</button>' : '')
      + '<button class="' + secondaryBtn + '" data-mt-cancel="' + esc(r.id) + '">' + (r.status === 'waiting' ? '✖ Withdraw' : '🗑️ Remove') + '</button></div>'
      + '<div data-mt-profilebox="' + esc(r.id) + '">' + (r.profile && MT.open[r.id] ? receivedHtml(r, d) : '') + '</div>';
    return reqRow(r.id, g === 'todo' ? 'todo' : '',
      '<b>' + esc(r.playerName) + '</b>' + (r.move ? '<span class="mt-tag">🔁 joins ' + esc(r.transferDate) + '</span>' : ''),
      'from ' + esc(r.otherClan) + ' · asked ' + esc(fmtDate(r.requestedAt)),
      (stuck ? todoChip('⚠️ move not finished') : (g === 'todo' ? todoChip('⬇️ levels not copied') : '')) + statusChip(r.status), body);
  }

  function renderTransfers() {
    var c = MT.container;
    var d = MT.data;
    if (!c || !d) return;
    injectStyles();
    var waitingIn = d.incoming.filter(function (r) { return r.status === 'waiting'; });
    var historyIn = d.incoming.filter(function (r) { return r.status !== 'waiting'; });
    var out = { todo: [], waiting: [], done: [] };
    d.outgoing.forEach(function (r) { out[outgoingGroup(r)].push(r); });
    var html = '';
    if (!d.ready) {
      html += '<div class="status err" style="margin-bottom:12px;">Member transfers are not switched on for this clan yet (the Worker needs TRANSFER_KEY and TRANSFER_CLANS). You can still look at a member\'s profile under Profile lookup.</div>';
    }
    var errs = Object.keys(d.errors || {});
    if (errs.length) html += '<div class="status err" style="margin-bottom:12px;">Could not check: ' + errs.map(function (k) { return esc(d.errors[k]); }).join('; ') + '</div>';

    var tabs = [['inbox', '📥 Inbox', pill(waitingIn.length)], ['new', '📨 New request', ''], ['sent', '📤 Sent', pill(out.todo.length)], ['lookup', '🗂️ Profile lookup', '']];
    html += '<div class="mt-subtabs">' + tabs.map(function (t) {
      return '<button type="button" class="mt-sub' + (MT.sub === t[0] ? ' active' : '') + '" data-mt-sub="' + t[0] + '">' + t[1] + ' ' + t[2] + '</button>';
    }).join('') + '</div>';

    // ---- Inbox: requests from other clans
    html += '<div class="mt-view' + (MT.sub === 'inbox' ? ' active' : '') + '" data-mt-viewpane="inbox">'
      + '<div class="mt-grp todo">⏳ Needs your answer (' + waitingIn.length + ')</div>'
      + (waitingIn.length ? waitingIn.map(function (r) { return incomingRow(r, d); }).join('') : '<p style="' + muted + 'text-align:left;margin:0;">' + (d.incoming.length ? '🎉 Nothing waiting.' : 'No requests.') + '</p>')
      + (historyIn.length ? '<details class="mt-hist" style="margin-top:14px;"><summary>History (' + historyIn.length + '): answered requests</summary><div style="margin-top:8px;">'
        + historyIn.map(function (r) { return incomingRow(r, d); }).join('') + '</div></details>' : '')
      + '</div>';

    // ---- New request
    html += '<div class="mt-view' + (MT.sub === 'new' ? ' active' : '') + '" data-mt-viewpane="new">'
      + '<details style="margin:0 0 12px;font-size:13px;' + muted + 'text-align:left;"><summary style="cursor:pointer;color:var(--primary-soft);font-weight:600;">How does this work?</summary>'
      + '<p style="margin:6px 0 0;">For a player who joined us from another cCc clan. Their superiors choose which member it is and approve before anything is shared or moved. '
      + 'With <b>Move the member</b> ticked, approving removes them there (end date = the transfer date, reason "Transferred to ' + esc(d.clan || 'us') + '") and adds them here with that date as join date, with their troop, hero and captain levels and their login. '
      + 'Added them here by hand already? Pick them under <b>Their name here</b>: nothing is added twice, and a login linked here is kept.</p></details>'
      + '<div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));">'
      + '<div><label for="mtClan">Clan</label><select id="mtClan">' + (d.clans || []).map(function (cl) { return '<option>' + esc(cl) + '</option>'; }).join('') + '</select></div>'
      + '<div><label for="mtPlayer">Their name in that clan</label><input type="text" id="mtPlayer" placeholder="Player name there"></div>'
      + '<div><label for="mtNameHere">Their name here</label><input type="text" id="mtNameHere" list="mtMemberList" placeholder="Same as there (or pick a member)">'
      + '<datalist id="mtMemberList">' + d.members.filter(function (m) { return m.status === 'current'; }).map(function (m) { return '<option value="' + esc(m.name) + '"></option>'; }).join('') + '</datalist>'
      + '<div id="mtNameHereNote" style="font-size:12px;text-align:left;margin-top:2px;"></div></div>'
      + '<div><label for="mtDate">Transfer date</label><input type="date" id="mtDate" value="' + today() + '"></div></div>'
      + '<div class="form-grid" style="grid-template-columns:1fr;"><div><label for="mtNote">Note (optional)</label><input type="text" id="mtNote" placeholder="e.g. moved over in the merge"></div></div>'
      + '<div class="mt-move"><label><input type="checkbox" id="mtMove" checked> 🔁 Move the member</label>'
      + '<div style="font-size:12px;' + muted + 'margin:4px 0 0 24px;">Remove there, add here with the transfer date, copy their levels. Untick to only ask for their profile.</div></div>'
      + '<button class="btn" id="mtSend"' + (d.ready ? '' : ' disabled') + '>📨 Send request</button>'
      + '<div id="mtSendStatus" class="status" style="display:none;"></div></div>';

    // ---- Sent: our requests
    function group(title, cls, list) {
      return list.length ? '<div class="mt-grp ' + cls + '">' + title + ' (' + list.length + ')</div>' + list.map(function (r) { return outgoingRow(r, d); }).join('') : '';
    }
    html += '<div class="mt-view' + (MT.sub === 'sent' ? ' active' : '') + '" data-mt-viewpane="sent">'
      + (d.outgoing.length ? '' : '<p style="' + muted + 'text-align:left;margin:0;">No requests sent.</p>')
      + group('⚡ Needs action', 'todo', out.todo) + group('⏳ Waiting for their answer', '', out.waiting)
      + (out.done.length ? '<details class="mt-hist" style="margin-top:14px;"' + (out.todo.length || out.waiting.length ? '' : ' open') + '><summary>Completed (' + out.done.length + ')</summary><div style="margin-top:8px;">'
        + out.done.map(function (r) { return outgoingRow(r, d); }).join('') + '</div></details>' : '')
      + '</div>';

    // ---- Profile lookup: any of our members
    html += '<div class="mt-view' + (MT.sub === 'lookup' ? ' active' : '') + '" data-mt-viewpane="lookup">'
      + '<p style="' + muted + 'font-size:13px;margin:0 0 8px;text-align:left;">What another clan would receive. Also handy to print a (former) member\'s full record.</p>'
      + '<div class="form-grid" style="grid-template-columns:2fr 1fr;align-items:end;"><div><label for="mtOwn">Member</label><select id="mtOwn"><option value="">— pick —</option>' + memberOptions(d.members) + '</select></div>'
      + '<div><button class="' + secondaryBtn + '" id="mtOwnShow">👁️ Show profile</button></div></div><div id="mtOwnBox"></div></div>';

    c.innerHTML = html;
    afterRender();
  }

  function rowStatus(id, msg, ok) {
    MT.container.querySelectorAll('[data-mt-rowstatus="' + CSS.escape(id) + '"]').forEach(function (el) { setStatus(el, msg, ok); });
  }
  var q = function (attr, id) { return MT.container.querySelector('[' + attr + '="' + CSS.escape(id) + '"]'); };

  // "Their name here": is it (or does it look like) someone we have already? Then the move merges
  // into that member (no second one): the levels are added, and their login if ours has none.
  function nameHereNote() {
    var el = $('mtNameHereNote');
    if (!el) return;
    var typed = ($('mtNameHere').value || $('mtPlayer').value || '').trim();
    var current = (MT.data.members || []).filter(function (m) { return m.status === 'current'; });
    var same = typed && current.find(function (m) { return key(m.name) === key(typed); });
    if (same) { el.innerHTML = '<span style="color:var(--mt-ok);">✔ Already a member here: the move goes into "' + esc(same.name) + '" (their levels are added, and their login if ours has none).</span>'; return; }
    var like = typed ? current.map(function (m) { return { m: m, s: likeness(typed, m) }; }).filter(function (x) { return x.s >= 50; })
      .sort(function (a, b) { return b.s - a.s; }).slice(0, 3) : [];
    el.innerHTML = like.length ? '<span style="color:var(--mt-warn);">Already here under another name? </span>' + like.map(function (x) {
      return '<a href="#" data-mt-pickhere="' + esc(x.m.name) + '">' + esc(x.m.name) + '</a>';
    }).join(', ') + '<span style="color:var(--mt-warn);"> — pick it, or a new member "' + esc(typed) + '" is added.</span>' : '';
  }

  /** After every draw: a likely match is picked already (the superior can change it). */
  function afterRender() {
    MT.container.querySelectorAll('select[data-mt-guess]').forEach(function (sel) {
      if (!sel.value && sel.getAttribute('data-mt-guess')) sel.value = sel.getAttribute('data-mt-guess');
    });
  }

  function sendRequest(send) {
    var st = $('mtSendStatus');
    var playerName = $('mtPlayer').value.trim();
    var move = $('mtMove').checked;
    var date = $('mtDate').value;
    if (!playerName) { setStatus(st, 'Enter the player\'s name in that clan.', false); return; }
    if (move && !date) { setStatus(st, 'Pick the transfer date.', false); return; }
    if (move && !confirm('Transfer "' + playerName + '" from ' + $('mtClan').value + ' to us on ' + date + '? Once their superiors approve, the player is removed there and added here' + ($('mtNameHere').value.trim() ? ' as "' + $('mtNameHere').value.trim() + '"' : '') + '.')) return;
    setStatus(st, 'Sending…');
    send.disabled = true;
    post({ action: 'requestTransferProfile', toClan: $('mtClan').value, playerName: playerName, note: $('mtNote').value.trim(),
      move: move, transferDate: date, nameHere: $('mtNameHere').value.trim() }).then(function (r) {
      send.disabled = false;
      if (r && r.success) { window.MemberTransfers.load().then(function () { setStatus($('mtSendStatus'), r.message, true); }); }
      else setStatus(st, (r && (r.message || r.error)) || 'Failed.', false);
    }).catch(function (e) { send.disabled = false; setStatus(st, 'Error: ' + e.message, false); });
  }

  /** One click handler for the whole tab (the tab is redrawn often). */
  function onClick(e) {
    var t = e.target;
    var el = function (attr) { return t.closest ? t.closest('[' + attr + ']') : null; };
    var b, id;
    if ((b = el('data-mt-pickhere'))) { e.preventDefault(); $('mtNameHere').value = b.getAttribute('data-mt-pickhere'); nameHereNote(); return; }
    if ((b = el('data-mt-sub'))) {
      MT.sub = b.getAttribute('data-mt-sub');
      MT.container.querySelectorAll('[data-mt-sub]').forEach(function (x) { x.classList.toggle('active', x === b); });
      MT.container.querySelectorAll('[data-mt-viewpane]').forEach(function (v) { v.classList.toggle('active', v.getAttribute('data-mt-viewpane') === MT.sub); });
      return;
    }
    if ((b = el('data-mt-toggle'))) {
      id = b.getAttribute('data-mt-toggle');
      var row = b.parentElement, open = !row.classList.contains('open');
      // one open row at a time within the same list
      row.parentElement.querySelectorAll('.mt-req.open').forEach(function (x) { x.classList.remove('open'); MT.rows[x.getAttribute('data-mt-req')] = false; });
      row.classList.toggle('open', open);
      MT.rows[id] = open;
      return;
    }
    if (t.closest && t.closest('#mtSend')) { sendRequest($('mtSend')); return; }
    if ((b = el('data-mt-preview'))) {
      id = b.getAttribute('data-mt-preview');
      var name = q('data-mt-member', id).value;
      var target = q('data-mt-previewbox', id);
      if (!name) { rowStatus(id, 'Pick which member it is first.', false); return; }
      rowStatus(id, '');
      if (target.innerHTML) { target.innerHTML = ''; return; }
      showProfile(name, target, id, true);
      return;
    }
    if ((b = el('data-mt-approve'))) {
      id = b.getAttribute('data-mt-approve');
      var who = q('data-mt-member', id).value;
      var req = MT.data.incoming.find(function (r) { return r.id === id; });
      if (!who) { rowStatus(id, 'Pick which member it is first.', false); return; }
      if (!confirm(req.move
        ? 'Transfer "' + who + '" to ' + req.otherClan + '? Their profile is shared, and if they are a member here they are removed (end date ' + req.transferDate + ', "Transferred to ' + req.otherClan + '").'
        : 'Share the profile of "' + who + '" with ' + req.otherClan + '?')) return;
      answer(id, true, who);
      return;
    }
    if ((b = el('data-mt-decline'))) {
      id = b.getAttribute('data-mt-decline');
      if (!confirm('Decline this request?')) return;
      answer(id, false, '');
      return;
    }
    if ((b = el('data-mt-view'))) {
      id = b.getAttribute('data-mt-view');
      var r = MT.data.outgoing.find(function (x) { return x.id === id; });
      if (!r || !r.profile) return;
      MT.open[id] = !MT.open[id];
      q('data-mt-profilebox', id).innerHTML = MT.open[id] ? receivedHtml(r, MT.data) : '';
      b.textContent = MT.open[id] ? '🔼 Hide profile' : '👁️ View profile';
      return;
    }
    if ((b = el('data-mt-cancel'))) {
      id = b.getAttribute('data-mt-cancel');
      var o = MT.data.outgoing.find(function (x) { return x.id === id; });
      if (!confirm(o && o.status === 'waiting' ? 'Withdraw this request?' : 'Remove this request (and the received profile) from the list?')) return;
      post({ action: 'cancelTransferRequest', id: id }).then(function () { window.MemberTransfers.load(); });
      return;
    }
    if ((b = el('data-mt-copy'))) {
      id = b.getAttribute('data-mt-copy');
      var to = q('data-mt-copyto', id).value;
      if (!to) { rowStatus(id, 'Pick our member first.', false); return; }
      if (!confirm('Add the received troop and hero levels (dated today) and captain history (with its own dates) to "' + to + '"?')) return;
      rowStatus(id, 'Copying…');
      post({ action: 'copyTransferLevels', id: id, memberName: to }).then(function (r2) {
        rowStatus(id, (r2 && (r2.message || r2.error)) || 'Failed.', !!(r2 && r2.success));
        if (r2 && r2.success && MT.onLevelsCopied) MT.onLevelsCopied();
      }).catch(function (err) { rowStatus(id, 'Error: ' + err.message, false); });
      return;
    }
    if ((b = el('data-mt-print'))) {
      var pr = MT.data.outgoing.find(function (x) { return x.id === b.getAttribute('data-mt-print'); });
      if (pr && pr.profile) printProfile(pr.profile);
      return;
    }
    if (t.id === 'mtOwnShow') {
      var own = $('mtOwn').value;
      if (own) showProfile(own, $('mtOwnBox'), null, true);
    }
  }

  function wireOnce() {
    if (MT.wired || !MT.container) return;
    MT.wired = true;
    MT.container.addEventListener('click', onClick);
    MT.container.addEventListener('input', function (e) {
      if (e.target && (e.target.id === 'mtNameHere' || e.target.id === 'mtPlayer')) nameHereNote();
    });
  }

  function answer(id, approve, memberName) {
    var note = (q('data-mt-note', id) || {}).value || '';
    rowStatus(id, approve ? 'Approving…' : 'Declining…');
    post({ action: 'answerTransferRequest', id: id, approve: approve, memberName: memberName, note: note.trim() }).then(function (r) {
      if (r && r.success) window.MemberTransfers.load();
      else rowStatus(id, (r && (r.message || r.error)) || 'Failed.', false);
    }).catch(function (e) { rowStatus(id, 'Error: ' + e.message, false); });
  }

  /** Shows a member's profile right below `target` (no pop-up). */
  function showProfile(name, target, statusId, withPrint) {
    target.innerHTML = '<p style="' + muted + '">Loading…</p>';
    post({ action: 'getMemberProfileSnapshot', memberName: name }).then(function (r) {
      if (!r || !r.success) { target.innerHTML = '<div class="status err">' + esc((r && (r.message || r.error)) || 'Failed.') + '</div>'; return; }
      target.innerHTML = '<div style="margin-top:10px;">' + profileHtml(r.profile) + '</div>'
        + (withPrint ? '<button class="' + secondaryBtn + '" style="margin-top:8px;">🖨️ Print / save as PDF</button>' : '');
      var pb = target.querySelector('button');
      if (pb) pb.addEventListener('click', function () { printProfile(r.profile); });
    }).catch(function (e) { target.innerHTML = '<div class="status err">Error: ' + esc(e.message) + '</div>'; });
  }

  // ---------------------------------------------------------------------------
  // A profile, as HTML (also used for printing)

  function table(headers, rows) {
    if (!rows.length) return '<p style="' + muted + 'margin:4px 0;">None.</p>';
    return '<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr>'
      + headers.map(function (h) { return '<th style="' + cell + '">' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td style="' + cell + '">' + v + '</td>'; }).join('') + '</tr>'; }).join('')
      + '</tbody></table></div>';
  }
  var pairs = function (list) {
    return (list || []).map(function (f) { return '<span style="white-space:nowrap;"><span style="' + muted + '">' + esc(f[0]) + ':</span> ' + esc(/^\d{4}-\d{2}-\d{2}/.test(String(f[1])) ? fmtDate(f[1]) : f[1]) + '</span>'; }).join(' · ');
  };
  var section = function (title, body, open) {
    return '<details' + (open ? ' open' : '') + ' style="margin:8px 0;"><summary style="cursor:pointer;font-weight:600;">' + title + '</summary><div style="padding:6px 0 0 4px;">' + body + '</div></details>';
  };

  /** Norms and chest targets made / missed: a coloured chip with the counts and the share met. */
  function scoreChip(label, c) {
    if (!c || !c.checked) return '<span style="display:inline-block;margin:2px 6px 2px 0;padding:4px 10px;border-radius:12px;font-size:12px;' + box + '">' + label + ': <i>nothing to judge</i></span>';
    var pct = Math.round(c.met / c.checked * 100);
    var col = pct >= 90 ? '#2e7d32' : pct >= 70 ? '#1565c0' : pct >= 50 ? '#ef6c00' : '#c62828';
    return '<span style="display:inline-block;margin:2px 6px 2px 0;padding:4px 10px;border-radius:12px;font-size:12px;border:1px solid ' + col + ';background:' + col + '22;">'
      + label + ': <b style="color:' + col + ';">' + c.met + ' made</b> · <b style="color:#c62828;">' + c.missed + ' missed</b> <span style="' + muted + '">(' + pct + '% of ' + c.checked + ')</span></span>';
  }
  var mark = function (met) { return met ? '<span style="color:#2e7d32;font-weight:700;white-space:nowrap;">✅ made</span>' : '<span style="color:#c62828;font-weight:700;white-space:nowrap;">❌ missed</span>'; };

  function profileHtml(p) {
    var statusText = { current: 'current member', former: 'former member', unknown: 'not found' }[p.status] || p.status;
    var latest = p.troops && p.troops.latest || {};
    var troopLine = ['G', 'M', 'S', 'E', 'C'].filter(function (t) { return latest[t]; }).map(function (t) {
      return '<b>' + t + '</b> ' + esc(latest[t].level) + ' <span style="font-size:11px;' + muted + '">(' + esc(fmtDate(latest[t].date)) + ')</span>';
    }).join(' · ');
    var hero = p.heroes && p.heroes.latest;
    var caps = (p.captains && p.captains.latest) || {};
    var captainLine = ['Helen', 'Hercules', 'Heimdall', 'Beowulf', 'Skadi'].concat(Object.keys(caps).filter(function (c) { return ['Helen', 'Hercules', 'Heimdall', 'Beowulf', 'Skadi'].indexOf(c) === -1; }))
      .filter(function (c) { return caps[c]; }).map(function (c) {
        return '<b>' + esc(c) + '</b> ' + (caps[c].stars != null ? '★' + esc(caps[c].stars) + ' ' : '') + (caps[c].level != null ? 'Lv ' + esc(caps[c].level) : '')
          + ' <span style="font-size:11px;' + muted + '">(' + esc(fmtDate(caps[c].date)) + ')</span>';
      }).join(' · ');
    var totalPts = (p.chests || []).reduce(function (s, c) { return s + (Number(c.points) || 0); }, 0);
    var h = '<div style="' + box + 'text-align:left;">'
      + '<div style="font-size:16px;font-weight:700;">' + esc(p.member) + ' <span style="font-size:13px;font-weight:400;' + muted + '">— ' + esc(p.clan) + ', ' + esc(statusText) + '</span></div>'
      + '<div style="font-size:12px;' + muted + 'margin-bottom:6px;">Snapshot taken ' + esc(fmtDate(p.takenAt)) + '</div>'
      + '<div style="font-size:13px;line-height:1.7;">'
      + (p.joinDate ? '📅 Member since ' + esc(fmtDate(p.joinDate)) + '<br>' : '')
      + (p.previousNames && p.previousNames.length ? '🏷️ Earlier names: ' + esc(p.previousNames.join(', ')) + '<br>' : '')
      + (p.googleAccount ? '🔐 Login: ' + esc(p.googleAccount) + '<br>' : '')
      + (troopLine ? '⚔️ Troops: ' + troopLine + '<br>' : '')
      + (hero ? '🦸 Hero level: <b>' + esc(hero.level) + '</b> <span style="font-size:11px;' + muted + '">(' + esc(fmtDate(hero.date)) + ')</span><br>' : '')
      + (captainLine ? '🛡️ Captains: ' + captainLine + '<br>' : '')
      + '📦 Chest points: <b>' + totalPts.toLocaleString() + '</b> over ' + (p.chests || []).length + ' period(s) · 🎯 ' + (p.events || []).length + ' event(s) · ⚠️ ' + (p.warnings || []).length + ' warning(s)'
      + '</div>';
    // Overall: how many norms and chest targets were made / missed (snapshots from before this have none)
    var perf = p.performance;
    if (perf && !perf.error) {
      h += '<div style="margin:8px 0 2px;">' + scoreChip('🎯 Event norms', perf.norms) + scoreChip('📦 Chest targets', perf.chests) + '</div>';
    }
    h += section('📅 Memberships', table(['Name', 'Joined', 'Left', 'Reason', 'Came back'], (p.stints || []).map(function (s) {
      return [esc(s.name), esc(fmtDate(s.joined)), esc(fmtDate(s.left)), esc(s.reason), esc(fmtDate(s.rejoined || ''))];
    }).concat(p.status === 'current' ? [[esc(p.member), esc(fmtDate(p.joinDate)), '<i>now</i>', '', '']] : [])), true);
    if (perf && !perf.error) {
      var normRows = (perf.norms.list || []).map(function (n) {
        var res = n.target === 'Title' ? esc(n.title || 'No title') : Number(n.achieved).toLocaleString();
        return [esc(n.event) + '<div style="font-size:11px;' + muted + '">' + esc(n.type) + '</div>', esc(fmtDate(n.start)) + (n.end && n.end !== n.start ? ' → ' + esc(fmtDate(n.end)) : ''),
          res, n.target === 'Title' ? 'Title' : Number(n.target).toLocaleString(), mark(n.met)];
      });
      var chestRows = (perf.chests.list || []).map(function (c) {
        return [esc(c.period), esc(fmtDate(c.start)) + ' → ' + esc(fmtDate(c.end)), Number(c.points).toLocaleString(), Number(c.target).toLocaleString(), mark(c.met)];
      });
      h += section('🎯 Norms & chest targets (' + (perf.norms.met + perf.chests.met) + ' made, ' + (perf.norms.missed + perf.chests.missed) + ' missed)',
        '<div style="font-size:12px;font-weight:600;margin:4px 0;">Event norms</div>' + table(['Event', 'Date', 'Result', 'Norm', ''], normRows)
        + '<div style="font-size:12px;font-weight:600;margin:10px 0 4px;">Chest targets per period</div>' + table(['Period', 'Dates', 'Points', 'Target', ''], chestRows)
        + '<p style="font-size:11px;' + muted + 'margin:6px 0 0;">Same norms and rules as the profiling: events with a target for their troop level or a flat target; misses during a temporary exemption are left out.</p>', true);
    }
    // Events: the norm result next to each event that has one
    var normOf = {};
    ((perf && perf.norms && perf.norms.list) || []).forEach(function (n) { normOf[n.event] = n; });
    h += section('📦 Chest points per period', table(['Period', 'Chests', 'Points'], (p.chests || []).slice().reverse().map(function (c) {
      return [esc(fmtDate(c.start)) + (c.end ? ' → ' + esc(fmtDate(c.end)) : '') + (c.active ? ' <i>(active)</i>' : ''), esc(c.chests), esc(Number(c.points).toLocaleString())];
    })));
    h += section('🎯 Events', table(['Event', 'Details', 'Their result', 'Norm'], (p.events || []).map(function (e) {
      var n = normOf[e.event];
      return [esc(e.event), pairs(e.info), pairs(e.fields), n ? mark(n.met) : '<span style="' + muted + '">—</span>'];
    })));
    h += section('⚠️ Warnings', table(['Warning'], (p.warnings || []).map(function (w) { return [pairs(w)]; })));
    h += section('⚔️ Troop level history', table(['Date', 'Type', 'Level', 'Notes'], ((p.troops && p.troops.history) || []).slice().reverse().map(function (t) {
      return [esc(fmtDate(t.date)), esc(t.type), esc(t.level), esc(t.notes)];
    })));
    h += section('🦸 Hero level history', table(['Date', 'Level'], ((p.heroes && p.heroes.history) || []).slice().reverse().map(function (t) {
      return [esc(fmtDate(t.date)), esc(t.level)];
    })));
    if (p.captains) h += section('🛡️ Captain history', table(['Date', 'Captain', 'Stars', 'Level'], (p.captains.history || []).slice().reverse().map(function (c) {
      return [esc(fmtDate(c.date)), esc(c.captain), c.stars != null ? '★' + esc(c.stars) : '—', c.level != null ? esc(c.level) : '—'];
    })));
    return h + '</div>';
  }

  function printProfile(p) {
    var w = window.open('', '_blank');
    if (!w) { alert('Allow pop-ups for this site to print the profile.'); return; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>' + esc(p.member) + ' — ' + esc(p.clan) + '</title>'
      + '<style>body{font-family:Segoe UI,Arial,sans-serif;color:#222;margin:20px;} details>summary{list-style:none;} th{background:#f2f2f2;}</style></head><body>'
      + profileHtml(p).replace(/<details[^>]*>/g, '<details open>') + '<script>setTimeout(function(){window.print();},300);<\/script></body></html>');
    w.document.close();
  }

  window.MemberTransfers = {
    /** opts: { container, badge (tab button id), onLevelsCopied() } */
    init: function (opts) {
      MT.container = $(opts.container);
      MT.badge = opts.badge ? $(opts.badge) : null;
      MT.onLevelsCopied = opts.onLevelsCopied;
      wireOnce();
      injectStyles();
      if (MT.badge) MT.badgeText = MT.badge.textContent;
    },
    load: function () {
      if (!MT.container) return Promise.resolve();
      if (!MT.data) MT.container.innerHTML = '<p style="' + muted + '">Loading…</p>';
      return post({ action: 'getTransferRequests' }).then(function (r) {
        if (!r || !r.success) { MT.container.innerHTML = '<div class="status err">' + esc((r && (r.message || r.error)) || 'Could not load the transfer requests.') + '</div>'; return; }
        MT.data = r;
        renderTransfers();
        window.MemberTransfers.updateBadge();
      }).catch(function (e) { MT.container.innerHTML = '<div class="status err">Error: ' + esc(e.message) + '</div>'; });
    },
    /** Show how many requests from other clans wait for an answer on the tab button. */
    updateBadge: function () {
      if (!MT.badge || !MT.data) return;
      var n = MT.data.incoming.filter(function (r) { return r.status === 'waiting'; }).length;
      MT.badge.textContent = MT.badgeText + (n ? ' (' + n + ')' : '');
      MT.badge.style.color = n ? 'var(--mt-warn, #ffb300)' : '';
    },
    /** For the badge only, without drawing the tab (e.g. right after the page loads). */
    check: function () {
      return post({ action: 'getTransferRequests' }).then(function (r) {
        if (r && r.success) { MT.data = r; window.MemberTransfers.updateBadge(); }
      }).catch(function () {});
    },
  };
})();
