/* NyAISaathi — interactive, source-linked legal document workspace. */
(() => {
  'use strict';

  const state = {
    files: [], results: [], comparisons: [], sharedFacts: [], selectedIndex: 0,
    activeTab: 'overview', translated: false, demo: false, familySummary: null,
    familyTranslated: false, askHistory: {}, notedItems: new Set(), evidenceItems: [],
    selectedEvidenceIndex: 0, sourceTranslation: '', glossaryQuery: '', advocatePrep: null,
    advocateBusy: false
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const LANG = { 'en-IN': 'English', 'bn-IN': 'Bengali', 'hi-IN': 'Hindi' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const list = value => Array.isArray(value) ? value : [];
  const currentResult = () => state.results[state.selectedIndex] || null;
  const currentSource = () => currentResult()?.source_document || {};
  const currentAnalysis = () => {
    const result = currentResult();
    return state.translated && result?.analysisTranslated ? result.analysisTranslated : (result?.analysis || {});
  };
  const bytes = value => value < 1024 ? `${value} B` : value < 1048576 ? `${(value / 1024).toFixed(1)} KB` : `${(value / 1048576).toFixed(1)} MB`;

  function toast(message) {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('visible'), 3800);
  }

  async function fetchJSON(url, options = {}) {
    let response;
    try { response = await fetch(url, options); }
    catch (_) { throw new Error('Could not reach NyAISaathi. Check your connection and try again.'); }
    let data;
    try { data = await response.json(); }
    catch (_) { throw new Error(`The server returned an unreadable response (HTTP ${response.status}). Check the service logs.`); }
    if (!response.ok) throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
    return data;
  }

  function setFeedback(message, type = 'error') {
    const node = $('#uploadFeedback');
    node.textContent = message;
    node.className = `feedback-message ${type}`;
    node.hidden = false;
  }
  function clearFeedback() {
    const node = $('#uploadFeedback');
    node.hidden = true;
    node.textContent = '';
  }

  function setLoading(isLoading, title = 'Reading your document', detail = 'Extracting text and preparing source-linked analysis…') {
    $('#uploadLoading').hidden = !isLoading;
    $('#analyzeBtn').disabled = isLoading;
    $('#demoBtn').disabled = isLoading;
    $('#loadingTitle').textContent = title;
    $('#loadingDetail').textContent = detail;
    $('#analyzeBtn').innerHTML = isLoading ? 'Working… <span>◌</span>' : 'Analyse document <span>↗</span>';
  }

  async function checkConnection() {
    const node = $('#apiStatus');
    try {
      const config = await fetchJSON('/api/config');
      node.classList.toggle('ready', !!config.ai_configured);
      node.classList.toggle('offline', !config.ai_configured);
      node.innerHTML = `<span class="connection-dot"></span><span>${config.ai_configured ? 'AI services connected' : 'Sample mode · AI not configured'}</span>`;
    } catch (_) {
      node.classList.add('offline');
      node.innerHTML = '<span class="connection-dot"></span><span>Service status unavailable</span>';
    }
  }

  function renderFileList() {
    const node = $('#fileList');
    if (!state.files.length) {
      node.innerHTML = '<div class="empty-files">Your selected documents will appear here.</div>';
      return;
    }
    node.innerHTML = state.files.map((file, index) => {
      const extension = file.name.includes('.') ? file.name.split('.').pop().toUpperCase() : 'FILE';
      return `<div class="file-item"><span class="file-badge">${esc(extension.slice(0, 4))}</span><span class="file-info"><b>${esc(file.name)}</b><small>${bytes(file.size)} · Ready to analyse</small></span><button class="remove-file" type="button" data-remove-file="${index}" aria-label="Remove ${esc(file.name)}">×</button></div>`;
    }).join('');
  }

  function acceptFiles(incoming) {
    const allowed = /\.(pdf|docx|txt|png|jpe?g|webp|tiff?)$/i;
    const maxTotal = 15 * 1024 * 1024;
    const combined = [...state.files, ...Array.from(incoming || [])];
    const unique = new Map();
    combined.forEach(file => {
      if (!allowed.test(file.name)) { toast(`Unsupported file type: ${file.name}`); return; }
      const key = `${file.name}:${file.size}:${file.lastModified}`;
      unique.set(key, file);
    });
    let valid = [...unique.values()];
    if (valid.some(file => file.size > maxTotal)) {
      valid = valid.filter(file => file.size <= maxTotal);
      toast('A file larger than 15 MB was excluded.');
    }
    if (valid.length > 3) { valid = valid.slice(0, 3); toast('A maximum of three documents can be compared at once.'); }
    if (valid.reduce((sum, file) => sum + file.size, 0) > maxTotal) {
      state.files = [];
      toast('Combined file size must be 15 MB or less.');
    } else state.files = valid;
    renderFileList();
    clearFeedback();
  }

  async function analyseFiles() {
    clearFeedback();
    if (!state.files.length) {
      setFeedback('Choose a document first, or explore the fictional sample to see all eight modules.', 'error');
      return;
    }
    const form = new FormData();
    state.files.forEach(file => form.append('documents', file));
    setLoading(true, 'Reading and analysing', 'Extracting text, identifying facts, dates and obligations, then checking source quotations…');
    try {
      const data = await fetchJSON('/api/analyze', { method: 'POST', body: form });
      setWorkspaceData(data);
      toast('Your document workspace is ready.');
    } catch (error) {
      setFeedback(error.message, 'error');
    } finally { setLoading(false); }
  }

  async function loadDemo() {
    clearFeedback();
    setLoading(true, 'Preparing the guided sample', 'Loading a clearly fictional bail-order example. No API key is needed for this sample.');
    try {
      const data = await fetchJSON('/api/demo');
      setWorkspaceData(data);
      toast('Fictional sample loaded. Explore all eight modules.');
    } catch (error) { setFeedback(error.message, 'error'); }
    finally { setLoading(false); }
  }

  function setWorkspaceData(data) {
    state.results = list(data.results);
    state.comparisons = list(data.comparisons);
    state.sharedFacts = list(data.shared_facts);
    state.selectedIndex = 0;
    state.activeTab = 'overview';
    state.translated = false;
    state.demo = !!data.demo;
    state.familySummary = null;
    state.familySummaryOriginal = null;
    state.familyTranslated = false;
    state.askHistory = {};
    state.notedItems = new Set();
    state.sourceTranslation = '';
    state.advocatePrep = null;
    state.selectedEvidenceIndex = 0;
    if (!state.results.length) { setFeedback('No document results were returned. Please try another file.', 'error'); return; }
    $('#resultsSection').hidden = false;
    $('#navDocCount')?.replaceChildren(document.createTextNode(String(state.results.length)));
    renderWorkspace();
    $('#resultsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setNavActive('overview');
  }

  function collectEvidence() {
    const analysis = currentAnalysis();
    const groups = [
      ['Fact', list(analysis.key_facts), item => `${item.label || 'Extracted fact'}: ${item.value || ''}`],
      ['Date', list(analysis.dates), item => `${item.label || 'Date'}: ${item.date || ''}`],
      ['Obligation', list(analysis.obligations), item => item.title || 'Condition'],
      ['Legal term', list(analysis.legal_terms), item => item.term || 'Legal term'],
      ['Missing information', list(analysis.missing_information), item => item.item || 'Information not located'],
      ['Attention flag', list(analysis.red_flags), item => item.title || 'Review point'],
      ['Advocate discussion', list(analysis.next_steps_to_discuss), item => item.step || 'Point to discuss']
    ];
    return groups.flatMap(([type, items, label]) => items.map(item => ({ type, label: label(item), item })));
  }

  function countMatched(items = collectEvidence()) {
    return items.filter(entry => entry.item.evidence_status === 'Source passage matched').length;
  }
  function countReview(items = collectEvidence()) {
    return items.filter(entry => entry.item.verification_required || entry.item.evidence_status !== 'Source passage matched' || entry.type === 'Missing information' || entry.type === 'Attention flag').length;
  }
  function sourceButton(item, label = 'View source passage') {
    const index = collectEvidence().findIndex(entry => entry.item === item);
    return index < 0 ? '' : `<button class="source-link" type="button" data-open-evidence="${index}">${esc(label)} ↗</button>`;
  }

  function renderInsightRail() {
    const analysis = currentAnalysis();
    const evidence = collectEvidence();
    $('#insightRail').innerHTML = `
      <article class="rail-card"><h4>Document integrity snapshot</h4>
        <div class="rail-metric"><span>Extracted findings</span><b>${evidence.length}</b></div>
        <div class="rail-metric"><span>Source passages matched</span><b>${countMatched(evidence)}</b></div>
        <div class="rail-metric"><span>Items to review</span><b>${countReview(evidence)}</b></div>
        <div class="rail-metric"><span>Dates found</span><b>${list(analysis.dates).length}</b></div>
        <div class="rail-metric"><span>Conditions found</span><b>${list(analysis.obligations).length}</b></div>
      </article>
      <article class="rail-card"><h4>Important distinction</h4><div class="rail-note"><span>ⓘ</span><span>A source match means the quotation appears in extracted text. It does not prove the document is authentic or the legal interpretation is correct.</span></div></article>
      <article class="rail-card"><h4>Move through the workspace</h4>
        <button class="rail-action" type="button" data-switch-tab="life">View dates and responsibilities →</button>
        <button class="rail-action" type="button" data-switch-tab="verify">Inspect original passages →</button>
        <button class="rail-action" type="button" data-switch-tab="lawyer">Prepare advocate questions →</button>
      </article>`;
  }

  function renderOverview() {
    const analysis = currentAnalysis();
    const source = currentSource();
    const facts = list(analysis.key_facts);
    const attention = [
      ...list(analysis.red_flags).map(item => ({ item, kind: 'red' })),
      ...list(analysis.missing_information).map(item => ({ item, kind: 'missing' }))
    ];
    const dates = list(analysis.dates);
    const stats = `<div class="metric-row"><div class="metric-box"><b>${facts.length}</b><small>Facts extracted</small></div><div class="metric-box"><b>${dates.length}</b><small>Dates identified</small></div><div class="metric-box"><b>${countReview()}</b><small>Items to review</small></div></div>`;
    return `<div class="results-content-grid">
      <div class="content-stack">
        <article class="surface-card"><div class="card-overline">DOCUMENT AT A GLANCE</div><div class="document-type-row"><h3>${esc(analysis.document_type || 'Legal document')}</h3><span class="doc-type-pill">${esc(source.extraction_method || 'Text extracted')}</span>${state.demo ? '<span class="sample-pill">FICTIONAL SAMPLE</span>' : ''}</div><p class="overview-text">${esc(analysis.document_overview || 'No plain-language overview was returned.')}</p>${stats}</article>
        <article class="surface-card"><div class="card-overline">THE MAIN POINTS</div><h3>What this document says</h3>${list(analysis.summary_bullets).length ? `<ul class="summary-points">${analysis.summary_bullets.map(point => `<li>${esc(point)}</li>`).join('')}</ul>` : '<div class="empty-state">No summary points were returned.</div>'}</article>
        <article class="surface-card"><div class="card-overline">FACTS FOUND IN THE DOCUMENT</div><h3>Key information</h3>${facts.length ? `<div class="facts-grid">${facts.map(fact => `<div class="fact-tile"><small>${esc(fact.label || 'Fact')}</small><strong>${esc(fact.value || 'Not stated')}</strong><div>${sourceButton(fact, 'Inspect source')}</div></div>`).join('')}</div>` : '<div class="empty-state">No key facts were identified in the extracted text.</div>'}</article>
        <article class="surface-card"><div class="card-overline">ATTENTION &amp; UNCERTAINTY</div><h3>Items worth a closer look</h3>${attention.length ? `<div class="attention-list">${attention.map(entry => `<div class="attention-item ${entry.kind === 'red' ? 'red' : ''}"><span class="attention-mark">${entry.kind === 'red' ? '!' : '?'}</span><div><b>${esc(entry.item.title || entry.item.item || 'Review point')}</b><p>${esc(entry.item.description || entry.item.reason || entry.item.verification_prompt || 'This item may need clarification with an advocate.')}</p>${sourceButton(entry.item, 'Inspect passage')}</div></div>`).join('')}</div>` : '<div class="empty-state">No specific attention flags were returned. This does not mean the document has been legally verified.</div>'}</article>
      </div>
      <div class="content-stack">
        <article class="surface-card"><div class="card-overline">FILE DETAILS</div><h3>Document snapshot</h3><p class="overview-text">${esc(source.file_name || 'Uploaded document')}</p><div class="rail-metric"><span>Pages extracted</span><b>${Number(source.page_count || 0)}</b></div><div class="rail-metric"><span>Characters extracted</span><b>${Number(source.character_count || 0).toLocaleString()}</b></div><div class="rail-metric"><span>Extraction method</span><b>${esc(source.extraction_method || 'Text extraction')}</b></div></article>
        <article class="surface-card"><div class="card-overline">DATES IDENTIFIED</div><h3>Important dates</h3>${dates.length ? `<div class="timeline-list">${dates.slice(0, 6).map(date => `<div class="timeline-entry"><div class="timeline-date">${esc(date.date || 'Date stated')}</div><h4>${esc(date.label || 'Date in document')}</h4><p>${esc(date.description || '')}</p>${sourceButton(date, 'View source')}</div>`).join('')}</div>` : '<div class="empty-state">No dates were confidently extracted.</div>'}</article>
        <article class="surface-card"><div class="card-overline">NEXT CONVERSATION</div><h3>Questions to raise</h3>${list(analysis.lawyer_questions).length ? `<ul class="summary-points">${analysis.lawyer_questions.slice(0, 5).map(question => `<li>${esc(question)}</li>`).join('')}</ul><button class="source-link" type="button" data-switch-tab="lawyer">Prepare advocate sheet →</button>` : '<div class="empty-state">No specific questions were generated. Discuss unclear wording with an advocate.</div>'}</article>
      </div>
    </div>`;
  }

  function renderLifeMap() {
    const analysis = currentAnalysis();
    const dates = [...list(analysis.dates)].sort((a, b) => String(a.date_iso || '9999').localeCompare(String(b.date_iso || '9999')));
    const obligations = list(analysis.obligations);
    const discussion = list(analysis.next_steps_to_discuss);
    return `<div class="content-stack">
      <article class="surface-card"><div class="card-overline">DATES MENTIONED IN THE DOCUMENT</div><h3>Your document timeline</h3><p class="overview-text">These are dates extracted from the uploaded file, not independently confirmed court dates. Check them against the latest court record or with an advocate.</p>${dates.length ? `<div class="timeline-list">${dates.map(date => `<div class="timeline-entry"><div class="timeline-date">${esc(date.date || 'Date stated')}</div><h4>${esc(date.label || 'Date in document')}</h4><p>${esc(date.description || '')}</p>${sourceButton(date, 'Open source passage')}</div>`).join('')}</div>` : '<div class="empty-state">No dates were identified in this document.</div>'}</article>
      <article class="surface-card"><div class="card-overline">EXPLICIT TERMS &amp; CONDITIONS</div><h3>What the document says someone must do or avoid</h3><p class="overview-text">Only items expressly stated in the text are labelled as actions or restrictions. Anything unclear is kept separate for verification.</p>${obligations.length ? `<div class="item-grid">${obligations.map(item => { const kind = item.kind === 'must_do' ? 'action' : item.kind === 'must_not_do' ? 'restriction' : 'unclear'; const label = kind === 'action' ? 'STATED ACTION' : kind === 'restriction' ? 'STATED RESTRICTION' : 'NEEDS CLARIFICATION'; return `<article class="info-item"><span class="item-label ${kind === 'action' ? 'label-must' : kind === 'restriction' ? 'label-restrict' : 'label-check'}">${label}</span><h4>${esc(item.title || 'Condition')}</h4><p>${esc(item.plain_language || 'See the original wording and ask an advocate for clarification.')}</p>${sourceButton(item, 'Check exact wording')}</article>`; }).join('')}</div>` : '<div class="empty-state">No explicit obligations or restrictions were identified.</div>'}</article>
      <article class="surface-card"><div class="card-overline">PERSONAL DISCUSSION CHECKLIST</div><h3>Points to confirm with an advocate</h3><p class="overview-text">Tick these off as you prepare for a conversation. This checklist is saved only in this browser session; it is not a legal compliance tracker.</p>${discussion.length ? `<div class="check-list">${discussion.map((item, index) => { const key = `discussion-${state.selectedIndex}-${index}`; return `<label class="check-row"><input type="checkbox" data-noted="${key}" ${state.notedItems.has(key) ? 'checked' : ''}><span><b>${esc(item.step || 'Point to discuss')}</b><small>${esc(item.reason || 'Ask a qualified advocate to clarify this point.')}</small>${sourceButton(item, 'View source')}</span></label>`; }).join('')}</div>` : '<div class="empty-state">No specific discussion points were generated. You can still discuss any unclear wording with an advocate.</div>'}</article>
    </div>`;
  }

  function highlightQuote(text, quote) {
    if (!quote) return esc(text);
    const escaped = quote.trim().split(/\s+/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
    try {
      const regex = new RegExp(escaped, 'i');
      const match = regex.exec(text);
      if (!match) return esc(text);
      return `${esc(text.slice(0, match.index))}<mark>${esc(match[0])}</mark>${esc(text.slice(match.index + match[0].length))}`;
    } catch (_) { return esc(text); }
  }

  function renderEvidence() {
    state.evidenceItems = collectEvidence();
    const items = state.evidenceItems;
    if (!items.length) return '<div class="empty-state">No findings were returned. You can still inspect the extracted text in the document details.</div>';
    const selectedIndex = Math.min(state.selectedEvidenceIndex, items.length - 1);
    const selected = items[selectedIndex];
    const pages = list(currentSource().pages);
    const pageNumber = selected.item.verified_page || selected.item.page;
    const page = pages.find(item => Number(item.page) === Number(pageNumber)) || pages[0];
    const quote = selected.item.quote || '';
    const text = page?.text || currentSource().full_text || 'No extracted source text is available.';
    const status = selected.item.evidence_status || 'Needs source check';
    return `<div class="evidence-layout">
      <div class="evidence-list">${items.map((entry, index) => `<button class="evidence-select ${index === selectedIndex ? 'active' : ''}" data-evidence-select="${index}" type="button"><b>${esc(entry.type)} · ${esc(entry.label)}</b><small>${entry.item.evidence_status === 'Source passage matched' ? '✓ Source passage matched' : '• Needs source check'} · ${entry.item.verified_page || entry.item.page ? `Page ${esc(entry.item.verified_page || entry.item.page)}` : 'Page not confirmed'}</small></button>`).join('')}</div>
      <div class="content-stack"><div class="verification-banner">A source match means these words were found in extracted text. OCR can misread text; a match does not confirm document authenticity, completeness or legal correctness.</div>
        <div class="source-viewer"><div class="source-viewer-head"><span>ORIGINAL EXTRACTED TEXT</span><span>${page?.page ? `PAGE ${esc(page.page)}` : 'SOURCE TEXT'}</span></div><div class="source-page">${highlightQuote(text, quote)}</div></div>
        <article class="surface-card"><div class="card-overline">SELECTED FINDING</div><h3>${esc(selected.label)}</h3><p class="overview-text">${esc(selected.item.plain_language || selected.item.description || selected.item.explanation || selected.item.reason || selected.item.verification_prompt || selected.item.value || selected.item.date || '')}</p><div class="rail-metric"><span>Evidence status</span><b>${esc(status)}</b></div><div class="rail-metric"><span>Source page</span><b>${selected.item.verified_page || selected.item.page || 'Not confirmed'}</b></div>${quote ? `<div class="modal-quote">“${esc(quote)}”</div>` : '<div class="empty-state">No exact source quotation was matched for this finding. Check the original document manually.</div>'}<div class="family-tools"><button class="btn btn-outline btn-small" id="translateSourceBtn" type="button">Translate extracted document text</button></div><div id="sourceTranslationResult">${state.sourceTranslation ? `<div class="source-translation"><h4>TRANSLATED ORIGINAL TEXT · ${esc(LANG[$('#targetLanguage').value])}</h4><p>${esc(state.sourceTranslation)}</p></div>` : ''}</div></article>
      </div></div>`;
  }

  function renderCompare() {
    const docs = state.results;
    const differences = list(state.comparisons);
    const shared = list(state.sharedFacts);
    const nodes = docs.map((result, index) => `<div class="case-node"><span>DOCUMENT ${index + 1}</span><b>${esc(result.analysis?.document_type || 'Legal document')}</b><span>${esc(result.source_document?.file_name || `Document ${index + 1}`)}</span></div>`).join('<span class="case-arrow">⟷</span>');
    return `<div class="content-stack">
      <article class="surface-card"><div class="card-overline">DOCUMENT RELATIONSHIP MAP</div><h3>Files in this workspace</h3><p class="overview-text">This map shows which files were uploaded together. It is not an official case chronology and does not establish how documents are legally related.</p>${docs.length > 1 ? `<div class="case-flow">${nodes}</div>` : '<div class="empty-state">Upload two or three related documents together to compare extracted information. One document is currently loaded.</div>'}<div class="compare-columns">${docs.map((result, index) => `<div class="compare-doc"><h4>${esc(result.source_document?.file_name || `Document ${index + 1}`)}</h4><small>${esc(result.analysis?.document_type || 'Legal document')} · ${Number(result.source_document?.page_count || 0)} page(s)</small><p class="overview-text">${esc(result.analysis?.document_overview || '')}</p></div>`).join('')}</div></article>
      <article class="surface-card"><div class="card-overline">CROSS-DOCUMENT REVIEW</div><h3>Values that differ</h3>${differences.length ? `<div class="item-list">${differences.map(item => `<div class="notice-block"><h4>${esc(item.label)}</h4>${list(item.entries).map(entry => `<p><b>${esc(entry.file_name)}:</b> ${esc(entry.value)} ${entry.page ? `(page ${esc(entry.page)})` : ''}</p>`).join('')}<p>${esc(item.notice || 'Different values were extracted. Ask an advocate whether the difference matters.')}</p></div>`).join('')}</div>` : '<div class="empty-state">No differing standardised values were identified. This is not a guarantee that the documents are consistent.</div>'}</article>
      <article class="surface-card"><div class="card-overline">REPEATED INFORMATION</div><h3>Facts appearing in more than one file</h3>${shared.length ? `<div class="facts-grid">${shared.map(item => `<div class="fact-tile"><small>${esc(item.label)}</small><strong>${esc(item.value)}</strong><small>Found in ${list(item.entries).length} uploaded documents</small></div>`).join('')}</div>` : '<div class="empty-state">No identical standardised facts were found across multiple uploaded documents.</div>'}</article>
    </div>`;
  }

  function renderAsk() {
    const history = state.askHistory[state.selectedIndex] || [];
    const prompts = [
      'What does this document say in simple language?',
      'What dates are mentioned in this document?',
      'What conditions or restrictions are explicitly written?',
      'What information is unclear or not found?',
      'What questions could I discuss with an advocate?'
    ];
    const messages = history.map(message => `<div class="chat-message ${message.role}">${esc(message.text)}${message.quote ? `<span class="chat-source">“${esc(message.quote)}” · ${message.page ? `Page ${esc(message.page)}` : 'Page not confirmed'}</span>` : ''}${message.note ? `<span class="chat-source">${esc(message.note)}</span>` : ''}</div>`).join('');
    return `<div class="qa-layout"><div class="prompt-list"><div class="card-overline">QUESTIONS TO GET STARTED</div>${prompts.map(prompt => `<button class="prompt-button" type="button" data-suggest="${esc(prompt)}">${esc(prompt)} →</button>`).join('')}<div class="rail-note"><span>ⓘ</span><span>Answers are limited to the extracted document text. If something is not stated, the assistant should say so.</span></div></div>
      <div class="chat-panel"><div class="chat-head"><span class="chat-avatar">✳</span><div><b>Ask this document</b><small>Document-grounded explanations · Not a lawyer</small></div></div><div class="chat-messages" id="chatMessages">${messages || '<div class="chat-message assistant">Hello. Ask me about a date, condition, name or legal term in this document. I will show a source quotation when one can be matched.</div>'}</div><form class="chat-form" id="askForm"><input class="chat-input" id="askInput" maxlength="700" autocomplete="off" placeholder="Ask a question about this document…" required><button id="askSendBtn" type="submit">Send ↗</button></form></div></div>`;
  }

  const generalGlossary = [
    ['FIR', 'First Information Report. A police record of information about a cognizable offence. Its contents and procedural significance depend on the facts and applicable law.'],
    ['Chargesheet', 'A report filed by the investigating agency after investigation. It presents the material the agency places before the court; it is not a finding of guilt.'],
    ['Bail', 'A court-authorised release from custody subject to the terms of the relevant order. Read the actual order for its conditions.'],
    ['Surety', 'A person who provides the assurance or security described in a court order. Ask an advocate about eligibility, documents and responsibilities.'],
    ['Personal bond', 'A written undertaking by a person to comply with terms set out in an order. Its amount and conditions must be read from the document.'],
    ['Summons', 'A formal direction to a person to appear before a court or authority. Check the issuing authority, date and instructions on the actual document.'],
    ['Warrant', 'A formal written authorisation issued by a competent authority. Its type, scope and effect depend on the document and applicable law.'],
    ['Affidavit', 'A written statement confirmed by oath or affirmation. The person making it is responsible for its contents.'],
    ['Cognizable offence', 'A category of offence for which police may have specified powers under criminal procedure law. Ask an advocate how the term applies to the cited provision.'],
    ['Remand', 'An order authorising custody for a specified period under legal procedure. The kind, duration and conditions must be checked in the actual order.'],
    ['Discharge', 'A court decision at a particular stage that may release an accused from the proceedings where legal requirements are met. Its exact effect depends on the order.'],
    ['Acquittal', 'A court finding that an accused is not guilty of the charge(s) tried. Read the judgment and its reasoning for the specific outcome.']
  ];

  function renderGlossary() {
    const analysis = currentAnalysis();
    const query = state.glossaryQuery.trim().toLowerCase();
    const extracted = list(analysis.legal_terms).map(term => ({ term: term.term || 'Legal term', explanation: term.explanation || '', custom: true, source: term }));
    const general = generalGlossary.filter(item => !extracted.some(term => term.term.toLowerCase() === item[0].toLowerCase())).map(item => ({ term: item[0], explanation: item[1], custom: false }));
    const all = [...extracted, ...general].filter(item => `${item.term} ${item.explanation}`.toLowerCase().includes(query));
    return `<div class="content-stack"><article class="surface-card"><div class="card-overline">CONTEXTUAL LEGAL LANGUAGE</div><h3>Terms, without the jargon.</h3><p class="overview-text">Terms detected in your document appear first. General learning notes are included for context only; legal meaning depends on the facts, provision and court order.</p><input class="glossary-search" id="glossarySearch" type="search" placeholder="Search for a legal term…" value="${esc(state.glossaryQuery)}"></article><div class="glossary-grid">${all.map(item => `<article class="glossary-card"><div class="term-lang">${item.custom ? 'FOUND IN THIS DOCUMENT' : 'GENERAL LEARNING NOTE'}</div><h4>${esc(item.term)}</h4><p>${esc(item.explanation)}</p>${item.custom ? sourceButton(item.source, 'See original wording') : ''}</article>`).join('') || '<div class="empty-state">No matching terms. Try a different search.</div>'}</div></div>`;
  }

  async function generateFamilySummary() {
    const button = $('#familyGenerateBtn');
    if (button) { button.disabled = true; button.textContent = 'Preparing family explanation…'; }
    try {
      const data = await fetchJSON('/api/family-summary', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_text: currentSource().full_text, analysis: currentResult().analysis })
      });
      state.familySummary = data;
      state.familySummaryOriginal = null;
      state.familyTranslated = false;
      renderWorkspace();
      toast('Family-friendly explanation prepared.');
    } catch (error) {
      toast(error.message);
      if (button) { button.disabled = false; button.textContent = 'Generate family explanation'; }
    }
  }

  function renderFamily() {
    if (!state.familySummary) {
      return `<article class="surface-card"><div class="card-overline">FAMILY SUPPORT MODE</div><h3>Help a family member understand the paperwork.</h3><p class="overview-text">Create a calm, plain-language explanation. It separates what the document says from questions that need an advocate's explanation.</p><div class="family-tools"><button class="btn btn-primary" id="familyGenerateBtn" type="button">Generate family explanation ↗</button><button class="btn btn-outline" id="familyUseExistingBtn" type="button">Use current document summary</button></div><div class="verification-banner" style="margin-top:15px">This is a simplified explanation, not a separate legal opinion. Confirm important legal meaning with a qualified advocate.</div></article>`;
    }
    const family = state.familySummary;
    return `<div class="content-stack"><article class="family-card"><div class="card-overline">FAMILY SUPPORT MODE</div><h3>${esc(family.heading || 'A simpler explanation for family')}</h3><p>${esc(family.simple_summary || '')}</p><h4>What the document says</h4><ul>${list(family.what_the_document_says).map(item => `<li>${esc(item)}</li>`).join('')}</ul><h4>Questions to ask the advocate</h4><ul>${list(family.questions_to_ask).map(item => `<li>${esc(item)}</li>`).join('')}</ul><p><strong>Keep in mind:</strong> ${esc(family.caution || 'Confirm the document and its meaning with a qualified advocate.')}</p><div class="family-tools"><button class="btn btn-outline btn-small" id="familyTranslateBtn" type="button">Translate family view</button><button class="btn btn-outline btn-small" id="familyListenBtn" type="button">▶ Listen</button><button class="btn btn-outline btn-small" id="familyCopyBtn" type="button">Copy summary</button><button class="btn btn-light btn-small" id="familyResetBtn" type="button">Start again</button></div></article></div>`;
  }

  function advocateItems() {
    const analysis = currentAnalysis();
    if (state.advocatePrep?.questions?.length) return state.advocatePrep.questions;
    const generated = list(analysis.lawyer_questions).map(question => ({ question, why_ask: 'This question is based on an item identified in the document analysis.', quote: '', page: null }));
    const missing = list(analysis.missing_information).map(item => ({ question: item.verification_prompt || `Could you clarify ${item.item || 'this information'}?`, why_ask: item.reason || 'This information was not located clearly in the uploaded file.', quote: item.quote || '', page: item.page || null }));
    const discussion = list(analysis.next_steps_to_discuss).map(item => ({ question: item.step || item.reason || 'Could you clarify this point?', why_ask: item.reason || 'This is a point to confirm with an advocate.', quote: item.quote || '', page: item.page || null }));
    const combined = [...generated, ...missing, ...discussion];
    const seen = new Set();
    return combined.filter(item => {
      const key = item.question.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key); return true;
    });
  }

  function renderLawyer() {
    const items = advocateItems();
    return `<div class="content-stack"><article class="lawyer-sheet"><div class="card-overline">TAKE THIS TO YOUR ADVOCATE</div><h3>Prepare for a more informed conversation.</h3><p>Select the questions and clarification points you want to take to a qualified advocate. This is a preparation sheet, not legal instructions.</p><div class="family-tools"><button class="btn btn-primary btn-small" id="generateAdvocateBtn" type="button" ${state.advocateBusy ? 'disabled' : ''}>${state.advocateBusy ? 'Generating…' : 'Generate tailored questions ↗'}</button><button class="btn btn-outline btn-small" id="printLawyerBtn" type="button">Print preparation sheet</button><button class="btn btn-outline btn-small" id="copyLawyerBtn" type="button">Copy selected</button></div><div class="advocate-question-list">${items.length ? items.map((item, index) => `<label class="question-row"><input type="checkbox" data-lawyer-check="${index}" checked><span><b>QUESTION ${index + 1}</b><br>${esc(item.question || item.text || '')}<small>${esc(item.why_ask || '')}</small>${item.quote ? `<em>Source: “${esc(item.quote)}” ${item.page ? `· page ${esc(item.page)}` : ''}</em>` : ''}</span></label>`).join('') : '<div class="empty-state">No specific questions were generated. Discuss unclear passages with an advocate.</div>'}</div></article>
      <article class="surface-card"><div class="card-overline">INFORMATION TO VERIFY</div><h3>Not located or unclear</h3>${list(currentAnalysis().missing_information).length ? `<div class="item-list">${currentAnalysis().missing_information.map(item => `<div class="notice-block"><h4>${esc(item.item || 'Information')}</h4><p>${esc(item.reason || item.verification_prompt || '')}</p>${sourceButton(item, 'Inspect relevant passage')}</div>`).join('')}</div>` : '<div class="empty-state">No missing or unclear items were specifically returned. That does not establish that the document is complete.</div>'}</article></div>`;
  }

  function renderWorkspace() {
    const result = currentResult();
    if (!result) return;
    $('#documentSelector').innerHTML = state.results.map((item, index) => `<button class="document-chip ${index === state.selectedIndex ? 'active' : ''}" type="button" data-select-document="${index}">▤ ${esc(item.source_document?.file_name || `Document ${index + 1}`)}</button>`).join('');
    const source = currentSource();
    $('#docMeta').textContent = `${source.page_count || 0} page(s) · ${Number(source.character_count || 0).toLocaleString()} characters · ${state.results.length} document(s)`;
    $('#translationBanner').hidden = !state.translated;
    if (state.translated) $('#translationStatus').textContent = `Explanation translated into ${LANG[$('#targetLanguage').value] || 'the selected language'}. Original evidence quotations remain unchanged.`;
    $$('.module-tab').forEach(button => {
      const active = button.dataset.tab === state.activeTab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const renderers = {
      overview: renderOverview, life: renderLifeMap, verify: renderEvidence, compare: renderCompare,
      ask: renderAsk, glossary: renderGlossary, family: renderFamily, lawyer: renderLawyer
    };
    $('#resultsContent').innerHTML = (renderers[state.activeTab] || renderOverview)();
    renderInsightRail();
    $('#translateBtn').disabled = !result.analysis;
  }

  const tabTitles = {
    overview: 'Document overview', life: 'Legal Life Map', verify: 'Evidence & verification',
    compare: 'Document comparison', ask: 'Ask your document', glossary: 'Contextual legal glossary',
    family: 'Family support', lawyer: 'Advocate preparation'
  };

  function setNavActive(tab) {
    $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === tab || (tab === 'overview' && button.dataset.view === 'overview')));
    $('#breadcrumbTitle').textContent = tabTitles[tab] || (tab === 'home' ? 'Home' : 'Document workspace');
  }

  function switchTab(tab) {
    if (!tab) return;
    if (tab === 'home') {
      $('#home').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setNavActive('home');
      $('#sidebar').classList.remove('open');
      return;
    }
    if (!state.results.length) {
      toast('Upload a document or explore the fictional sample first.');
      $('#uploadPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    state.activeTab = tab;
    setNavActive(tab);
    renderWorkspace();
    $('#resultsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#sidebar').classList.remove('open');
  }

  function openModal(title, content) {
    $('#modalContent').innerHTML = `<h2 id="modalTitle">${esc(title)}</h2>${content}`;
    $('#modalBackdrop').hidden = false;
    $('#modalClose').focus();
  }
  function closeModal() { $('#modalBackdrop').hidden = true; }

  function openEvidence(index) {
    state.selectedEvidenceIndex = Number(index) || 0;
    switchTab('verify');
  }

  async function translateCurrent() {
    const button = $('#translateBtn');
    const target = $('#targetLanguage').value;
    const source = $('#sourceLanguage').value;
    if (source === target) { toast('Choose a different target language first.'); return; }
    button.disabled = true;
    button.textContent = 'Translating…';
    try {
      for (const result of state.results) {
        if (result.analysisTranslated?._translated_language === target) continue;
        const data = await fetchJSON('/api/translate', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ analysis: result.analysis, source_language: source, target_language: target })
        });
        result.analysisTranslated = data.analysis;
      }
      state.translated = true;
      renderWorkspace();
      toast(`Explanation translated into ${LANG[target]}.`);
    } catch (error) { toast(error.message); }
    finally { button.disabled = false; button.innerHTML = 'Translate summary ↗'; }
  }

  async function translateSource() {
    const button = $('#translateSourceBtn');
    if (!button) return;
    const target = $('#targetLanguage').value;
    const source = $('#sourceLanguage').value;
    if (target === source) { toast('Choose a different target language in the header.'); return; }
    button.disabled = true;
    button.textContent = 'Translating original text…';
    try {
      const data = await fetchJSON('/api/translate-text', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: currentSource().full_text || '', source_language: source, target_language: target })
      });
      state.sourceTranslation = data.translated_text;
      const result = $('#sourceTranslationResult');
      result.innerHTML = `<div class="source-translation"><h4>TRANSLATED ORIGINAL TEXT · ${esc(LANG[target])}</h4><p>${esc(data.translated_text)}</p></div>`;
      toast('Original document text translated. Check important wording against the source.');
    } catch (error) { toast(error.message); }
    finally { button.disabled = false; button.textContent = 'Translate extracted document text'; }
  }

  async function submitQuestion(event) {
    event.preventDefault();
    const input = $('#askInput');
    const question = input.value.trim();
    if (!question) return;
    const history = state.askHistory[state.selectedIndex] || (state.askHistory[state.selectedIndex] = []);
    history.push({ role: 'user', text: question });
    renderWorkspace();
    const messages = $('#chatMessages');
    if (messages) messages.insertAdjacentHTML('beforeend', '<div class="chat-message assistant" id="answerLoading">Checking the extracted document…</div>');
    try {
      const data = await fetchJSON('/api/ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_text: currentSource().full_text, question })
      });
      history.push({ role: 'assistant', text: data.answer, quote: data.evidence_quote, page: data.page, note: data.needs_advocate ? (data.why_verification || 'Please verify this point with a qualified advocate.') : 'This answer is limited to the extracted document text.' });
    } catch (error) {
      history.push({ role: 'assistant', text: error.message, note: 'The question could not be answered. Check the AI service configuration and retry.' });
    }
    renderWorkspace();
    const chat = $('#chatMessages');
    if (chat) chat.scrollTop = chat.scrollHeight;
  }

  async function generateAdvocateQuestions() {
    const button = $('#generateAdvocateBtn');
    state.advocateBusy = true;
    if (button) { button.disabled = true; button.textContent = 'Generating tailored questions…'; }
    try {
      const data = await fetchJSON('/api/advocate-prep', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_text: currentSource().full_text, analysis: currentResult().analysis })
      });
      state.advocatePrep = data;
      toast('Advocate preparation questions generated.');
    } catch (error) {
      toast(error.message);
    } finally {
      state.advocateBusy = false;
      renderWorkspace();
    }
  }

  function redactSummary() {
    const analysis = currentAnalysis();
    let text = [`NyAISaathi — ${analysis.document_type || 'Legal document'}`, analysis.document_overview, ...list(analysis.summary_bullets).map(item => `• ${item}`), '', 'This is an informational explanation, not legal advice. Verify details with a qualified advocate.'].join('\n');
    for (const fact of list(analysis.key_facts)) {
      if (['accused_name', 'complainant_name'].includes(fact.key) && fact.value) text = text.split(String(fact.value)).join('[PERSONAL NAME REDACTED]');
    }
    return text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL REDACTED]').replace(/\b\d{10}\b/g, '[PHONE REDACTED]').replace(/\b\d{12}\b/g, '[IDENTIFIER REDACTED]');
  }

  async function copyText(text, successMessage = 'Copied to clipboard.') {
    try { await navigator.clipboard.writeText(text); toast(successMessage); }
    catch (_) { openModal('Copy this text', `<div class="modal-quote">${esc(text)}</div>`); }
  }

  async function copySelectedQuestions() {
    const selected = $$('[data-lawyer-check]:checked').map(input => input.closest('.question-row')?.querySelector('span')?.innerText || '').map(value => value.replace(/^QUESTION \d+\s*/i, '').trim()).filter(Boolean);
    if (!selected.length) { toast('Select at least one question first.'); return; }
    await copyText(['NyAISaathi — Questions to discuss with an advocate', '', ...selected.map((question, index) => `${index + 1}. ${question}`), '', 'Preparation note only — not legal advice.'].join('\n'), 'Selected questions copied.');
  }

  function speakText(text, language = 'en-IN') {
    if (!('speechSynthesis' in window)) { toast('Speech playback is not supported in this browser.'); return; }
    if (!text.trim()) { toast('There is no explanation available to read aloud.'); return; }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  function handleDocumentClick(event) {
    const target = event.target;
    const remove = target.closest('[data-remove-file]');
    if (remove) { state.files.splice(Number(remove.dataset.removeFile), 1); renderFileList(); return; }
    const tab = target.closest('[data-tab]');
    if (tab) { state.activeTab = tab.dataset.tab; setNavActive(state.activeTab); renderWorkspace(); return; }
    const switchButton = target.closest('[data-switch-tab]');
    if (switchButton) { switchTab(switchButton.dataset.switchTab); return; }
    const navigation = target.closest('[data-view]');
    if (navigation) { switchTab(navigation.dataset.view); return; }
    const selectDocument = target.closest('[data-select-document]');
    if (selectDocument) {
      state.selectedIndex = Number(selectDocument.dataset.selectDocument);
      state.translated = false; state.familySummary = null; state.familySummaryOriginal = null; state.familyTranslated = false; state.sourceTranslation = ''; state.advocatePrep = null; state.selectedEvidenceIndex = 0;
      renderWorkspace(); return;
    }
    const openSource = target.closest('[data-open-evidence]');
    if (openSource) { openEvidence(openSource.dataset.openEvidence); return; }
    const selectEvidence = target.closest('[data-evidence-select]');
    if (selectEvidence) { state.selectedEvidenceIndex = Number(selectEvidence.dataset.evidenceSelect); renderWorkspace(); return; }
    const suggestion = target.closest('[data-suggest]');
    if (suggestion) { const input = $('#askInput'); input.value = suggestion.dataset.suggest; input.focus(); return; }
    if (target.closest('#translateSourceBtn')) { translateSource(); return; }
    if (target.closest('#familyGenerateBtn')) { generateFamilySummary(); return; }
    if (target.closest('#familyUseExistingBtn')) {
      const analysis = currentAnalysis();
      state.familySummary = { heading: 'A simpler explanation for family', simple_summary: analysis.document_overview || '', what_the_document_says: list(analysis.summary_bullets), questions_to_ask: list(analysis.lawyer_questions), caution: 'This is a simplified restatement of the document analysis. Confirm legal meaning with a qualified advocate.' };
      state.familyTranslated = false; renderWorkspace(); return;
    }
    if (target.closest('#familyTranslateBtn')) {
      if (!state.familySummary) return;
      const language = $('#targetLanguage').value;
      if (language === 'en-IN') { toast('Choose Bengali or Hindi in the header first.'); return; }
      const original = state.familySummaryOriginal || state.familySummary;
      fetchJSON('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ analysis: original, source_language: 'en-IN', target_language: language }) })
        .then(data => { state.familySummaryOriginal = original; state.familySummary = data.analysis; state.familyTranslated = true; renderWorkspace(); toast(`Family view translated into ${LANG[language]}.`); })
        .catch(error => toast(error.message));
      return;
    }
    if (target.closest('#familyListenBtn')) {
      const family = state.familySummary;
      speakText([family.simple_summary, ...list(family.what_the_document_says), ...list(family.questions_to_ask)].join('. '), state.familyTranslated ? $('#targetLanguage').value : 'en-IN');
      return;
    }
    if (target.closest('#familyCopyBtn')) {
      const family = state.familySummary;
      copyText([family.heading, family.simple_summary, ...list(family.what_the_document_says), ...list(family.questions_to_ask), family.caution].join('\n'), 'Family summary copied.');
      return;
    }
    if (target.closest('#familyResetBtn')) { state.familySummary = null; state.familySummaryOriginal = null; state.familyTranslated = false; renderWorkspace(); return; }
    if (target.closest('#generateAdvocateBtn')) { generateAdvocateQuestions(); return; }
    if (target.closest('#copyLawyerBtn')) { copySelectedQuestions(); return; }
    if (target.closest('#printLawyerBtn')) { window.print(); return; }
  }

  function bindEvents() {
    $('#browseBtn').addEventListener('click', event => { event.stopPropagation(); $('#fileInput').click(); });
    $('#dropZone').addEventListener('click', event => { if (!event.target.closest('button')) $('#fileInput').click(); });
    $('#dropZone').addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); $('#fileInput').click(); } });
    $('#fileInput').addEventListener('change', event => { acceptFiles(event.target.files); event.target.value = ''; });
    ['dragenter', 'dragover'].forEach(name => $('#dropZone').addEventListener(name, event => { event.preventDefault(); $('#dropZone').classList.add('dragover'); }));
    ['dragleave', 'drop'].forEach(name => $('#dropZone').addEventListener(name, event => { event.preventDefault(); $('#dropZone').classList.remove('dragover'); }));
    $('#dropZone').addEventListener('drop', event => acceptFiles(event.dataTransfer.files));
    $('#analyzeBtn').addEventListener('click', analyseFiles);
    $('#demoBtn').addEventListener('click', loadDemo);
    $$('[data-demo="true"]').forEach(button => button.addEventListener('click', loadDemo));
    $('#translateBtn').addEventListener('click', translateCurrent);
    $('#showOriginalBtn').addEventListener('click', () => { state.translated = false; renderWorkspace(); });
    $('#shareBtn').addEventListener('click', () => copyText(redactSummary(), 'Redacted summary copied. Review it before sharing.'));
    $('#speakBtn').addEventListener('click', () => {
      const analysis = currentAnalysis();
      speakText([analysis.document_overview, ...list(analysis.summary_bullets)].join('. '), state.translated ? $('#targetLanguage').value : 'en-IN');
    });
    $('#printBtn').addEventListener('click', () => window.print());
    $('#menuToggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
    $('#modalClose').addEventListener('click', () => { $('#modalBackdrop').hidden = true; });
    $('#modalBackdrop').addEventListener('click', event => { if (event.target === $('#modalBackdrop')) $('#modalBackdrop').hidden = true; });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') $('#modalBackdrop').hidden = true; });
    document.addEventListener('click', handleDocumentClick);
    $('#resultsContent').addEventListener('submit', event => { if (event.target.id === 'askForm') submitQuestion(event); });
    $('#resultsContent').addEventListener('input', event => {
      if (event.target.id === 'glossarySearch') {
        state.glossaryQuery = event.target.value;
        const cursor = event.target.selectionStart;
        renderWorkspace();
        const input = $('#glossarySearch');
        input.focus(); input.setSelectionRange(cursor, cursor);
      }
    });
    $('#resultsContent').addEventListener('change', event => {
      if (event.target.matches('[data-noted]')) {
        const key = event.target.dataset.noted;
        if (event.target.checked) state.notedItems.add(key); else state.notedItems.delete(key);
      }
    });
    $('#targetLanguage').addEventListener('change', () => {
      state.translated = false;
      if (state.familyTranslated && state.familySummaryOriginal) { state.familySummary = state.familySummaryOriginal; state.familyTranslated = false; }
      renderWorkspaceIfReady();
    });
    $$('[data-scroll]').forEach(button => button.addEventListener('click', () => $( `#${button.dataset.scroll}` )?.scrollIntoView({ behavior: 'smooth' })));
  }

  function renderWorkspaceIfReady() { if (state.results.length) renderWorkspace(); }
  bindEvents();
  checkConnection();
})();
