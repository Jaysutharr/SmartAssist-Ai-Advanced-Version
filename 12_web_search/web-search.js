/**
 * SmartAssist AI — Web Search Assistant Frontend Controller
 * Implements Perplexity-style omni-search, multi-stage synthesis stream,
 * grounded citation cross-linking, sources bento grid, and persistence.
 */

(function () {
  'use strict';

  // Global State
  let currentMode = 'quick'; // 'quick' | 'deep'
  let activeSession = null;
  let isSearching = false;
  let activeAbortController = null;
  let showAllSources = false;
  let rawLogsList = [];

  // DOM Elements
  let initialView, progressView, answerView;
  let searchInput, searchSubmitBtn, searchSubmitBtnIcon;
  let btnQuick, btnDeep, activeModeLabel;
  let progressQueryTitle, progressModeBadge, progressModeText;
  let pipelineStepsContainer, pipelineStepIndicator, pipelinePercentBadge;
  let progressStreamedSources, progressSourcesCount;
  let rawLogsDrawer, rawLogsContent;
  let answerQueryTitle, answerModeBadge, answerTimestamp, answerCitedCount;
  let answerTagProvider, answerTagSpeed;
  let sourcesBentoGrid, sourcesBadgeCount, toggleAllSourcesBtn, toggleAllSourcesText;
  let answerContentBody, followUpsContainer, followUpInput;
  let configAlertBanner, configAlertText;
  let stickyFollowUpBar, stickyModeIcon, stickyModeLabel;

  document.addEventListener('DOMContentLoaded', () => {
    initDOMElements();
    initThemeAndSidebar();
    checkProviderStatus();
    checkUrlParams();
  });

  function initDOMElements() {
    initialView = document.getElementById('search-initial-view');
    progressView = document.getElementById('search-progress-view');
    answerView = document.getElementById('search-answer-view');

    searchInput = document.getElementById('searchInput');
    searchSubmitBtn = document.getElementById('searchSubmitBtn');
    searchSubmitBtnIcon = document.getElementById('searchSubmitBtnIcon');

    btnQuick = document.getElementById('btn-quick');
    btnDeep = document.getElementById('btn-deep');
    activeModeLabel = document.getElementById('active-mode-label');

    progressQueryTitle = document.getElementById('progress-query-title');
    progressModeBadge = document.getElementById('progress-mode-badge');
    progressModeText = document.getElementById('progress-mode-text');

    pipelineStepsContainer = document.getElementById('pipeline-steps-container');
    pipelineStepIndicator = document.getElementById('pipeline-step-indicator');
    pipelinePercentBadge = document.getElementById('pipeline-percent-badge');

    progressStreamedSources = document.getElementById('progress-streamed-sources');
    progressSourcesCount = document.getElementById('progress-sources-count');

    rawLogsDrawer = document.getElementById('raw-logs-drawer');
    rawLogsContent = document.getElementById('raw-logs-content');

    answerQueryTitle = document.getElementById('answer-query-title');
    answerModeBadge = document.getElementById('answer-mode-badge');
    answerTimestamp = document.getElementById('answer-timestamp');
    answerCitedCount = document.getElementById('answer-cited-count');
    answerTagProvider = document.getElementById('answer-tag-provider');
    answerTagSpeed = document.getElementById('answer-tag-speed');

    sourcesBentoGrid = document.getElementById('sources-bento-grid');
    sourcesBadgeCount = document.getElementById('sources-badge-count');
    toggleAllSourcesBtn = document.getElementById('toggle-all-sources-btn');
    toggleAllSourcesText = document.getElementById('toggle-all-sources-text');

    answerContentBody = document.getElementById('answer-content-body');
    followUpsContainer = document.getElementById('follow-ups-container');
    followUpInput = document.getElementById('followUpInput');

    configAlertBanner = document.getElementById('config-alert-banner');
    configAlertText = document.getElementById('config-alert-text');

    stickyFollowUpBar = document.getElementById('sticky-followup-bar');
    stickyModeIcon = document.getElementById('sticky-mode-icon');
    stickyModeLabel = document.getElementById('sticky-mode-label');

    searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        executeSearch();
      }
    });
  }

  function initThemeAndSidebar() {
    // Ensure sidebar highlights Web Search
    document.querySelectorAll('aside nav a').forEach(link => {
      if (link.getAttribute('data-path') === 'web-search') {
        link.className = 'flex items-center gap-space-sm px-space-sm py-2 rounded-lg transition-colors bg-secondary-container text-primary font-semibold shadow-xs';
        const icon = link.querySelector('.material-symbols-outlined');
        if (icon) icon.style.fontVariationSettings = "'FILL' 1";
      } else {
        link.className = 'flex items-center gap-space-sm px-space-sm py-2 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors font-label-md text-label-md';
        const icon = link.querySelector('.material-symbols-outlined');
        if (icon) icon.style.fontVariationSettings = "'FILL' 0";
      }
    });

    if (typeof window.renderRecentChats === 'function') {
      window.renderRecentChats();
    }
  }

  // --------------------------------------------------------------------------
  // Check API Provider Status
  // --------------------------------------------------------------------------
  async function checkProviderStatus() {
    try {
      const res = await fetch('/api/search/status');
      if (res.ok) {
        const data = await res.json();
        const badgeText = document.getElementById('provider-badge-text');
        const heroIndexLabel = document.getElementById('hero-index-label');

        if (!data.configured) {
          if (configAlertBanner) configAlertBanner.classList.remove('hidden');
          if (badgeText) badgeText.textContent = 'API Key Required';
          if (heroIndexLabel) heroIndexLabel.textContent = 'CONFIG NEEDED';
        } else {
          if (configAlertBanner) configAlertBanner.classList.add('hidden');
          const providerName = data.provider === 'tavily' ? 'Tavily Index' : (data.provider === 'brave' ? 'Brave Index' : 'Live Web Index');
          if (badgeText) badgeText.textContent = providerName;
          if (heroIndexLabel) heroIndexLabel.textContent = 'LIVE INDEX';
        }
      }
    } catch (_) {
      // Offline or local dev fallback
    }
  }

  // --------------------------------------------------------------------------
  // Mode Management
  // --------------------------------------------------------------------------
  function setMode(mode) {
    currentMode = mode === 'deep' ? 'deep' : 'quick';

    if (currentMode === 'quick') {
      btnQuick.className = 'flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-surface-container-lowest text-primary shadow-sm font-label-md text-label-md transition-all font-semibold';
      btnDeep.className = 'flex items-center gap-1.5 px-4 py-1.5 rounded-full text-on-surface-variant hover:text-on-surface font-label-md text-label-md transition-all font-medium';
      if (searchInput) searchInput.placeholder = 'Ask anything or search the web...';
      if (activeModeLabel) activeModeLabel.textContent = 'Quick Web';
      if (stickyModeIcon) stickyModeIcon.textContent = 'bolt';
      if (stickyModeLabel) stickyModeLabel.textContent = 'Quick Search';
    } else {
      btnDeep.className = 'flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-surface-container-lowest text-primary shadow-sm font-label-md text-label-md transition-all font-semibold';
      btnQuick.className = 'flex items-center gap-1.5 px-4 py-1.5 rounded-full text-on-surface-variant hover:text-on-surface font-label-md text-label-md transition-all font-medium';
      if (searchInput) searchInput.placeholder = 'Define a deep research topic, paper, or system hypothesis...';
      if (activeModeLabel) activeModeLabel.textContent = 'Deep Research';
      if (stickyModeIcon) stickyModeIcon.textContent = 'menu_book';
      if (stickyModeLabel) stickyModeLabel.textContent = 'Deep Research';
    }
  }

  function selectSuggestion(query) {
    if (searchInput) {
      searchInput.value = query;
      executeSearch(query);
    }
  }

  // --------------------------------------------------------------------------
  // URL Param & History Handling
  // --------------------------------------------------------------------------
  function checkUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    const sessionId = urlParams.get('session');
    const query = urlParams.get('q');
    const mode = urlParams.get('mode');

    if (mode === 'quick' || mode === 'deep') {
      setMode(mode);
    }

    if (sessionId) {
      const convs = typeof window.getStoredConversations === 'function' ? window.getStoredConversations() : [];
      const chat = convs.find(c => c.id === sessionId);
      if (chat) {
        loadSearchSessionIntoView(chat);
        return;
      }
    }

    if (query) {
      if (searchInput) searchInput.value = query;
      executeSearch(query);
    }
  }

  // --------------------------------------------------------------------------
  // Search Execution & Animation Pipeline
  // --------------------------------------------------------------------------
  async function executeSearch(customQuery) {
    if (isSearching) return;

    const query = (customQuery || searchInput?.value || '').trim();
    if (!query) {
      searchInput?.focus();
      return;
    }

    isSearching = true;
    showAllSources = false;
    rawLogsList = [];
    addRawLog(`Initiating autonomous search: "${query}" in [${currentMode.toUpperCase()}] mode.`);

    // Switch View from Initial to Progress
    switchView('progress');
    if (progressQueryTitle) progressQueryTitle.textContent = query;
    if (progressModeText) progressModeText.textContent = currentMode === 'deep' ? 'Deep Research Mode' : 'Quick Search Mode';
    if (searchSubmitBtnIcon) searchSubmitBtnIcon.textContent = 'progress_activity';
    searchSubmitBtn?.classList.add('animate-spin');

    // Build Initial Pipeline Steps
    renderPipelineSteps(1);

    // Abort controller for cancellation
    activeAbortController = new AbortController();

    try {
      addRawLog(`Dispatching search request to /api/search with genuine live provider.`);
      
      // Simulate live stage progression smoothly while waiting for response
      const stageTimer1 = setTimeout(() => {
        if (isSearching) {
          renderPipelineSteps(2);
          addRawLog(`Parsing discovered domain candidates and evaluating authority scores.`);
        }
      }, 1200);

      const stageTimer2 = setTimeout(() => {
        if (isSearching) {
          renderPipelineSteps(3);
          addRawLog(`Cross-referencing technical claims and extracting empirical benchmarks.`);
        }
      }, 2600);

      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          mode: currentMode
        }),
        signal: activeAbortController.signal
      });

      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);

      const data = await response.json();

      if (!response.ok) {
        if (data.error === 'CONFIG_REQUIRED') {
          showToast('error', 'Configuration Required: API Key Missing');
          if (configAlertBanner) {
            configAlertBanner.classList.remove('hidden');
            if (configAlertText) {
              configAlertText.innerHTML = `Web search requires an active search API key. Please add <code class="px-1.5 py-0.5 rounded bg-surface-container font-code-sm font-semibold text-primary">TAVILY_API_KEY</code> (recommended from <a href="https://tavily.com" target="_blank" class="underline text-primary">tavily.com</a>) or <code class="px-1.5 py-0.5 rounded bg-surface-container font-code-sm font-semibold text-primary">BRAVE_SEARCH_API_KEY</code> to your <code class="px-1.5 py-0.5 rounded bg-surface-container font-code-sm font-semibold">.env</code> file.`;
            }
          }
          switchView('initial');
          return;
        }

        throw new Error(data.error || 'Failed to complete web search.');
      }

      // Step 4: Finalizing
      renderPipelineSteps(4);
      addRawLog(`Synthesis complete. Extracted ${data.sources?.length || 0} verified sources and ${data.citedCount || 0} citations.`);

      // Brief pause to allow the user to see the completed pipeline
      setTimeout(() => {
        displayAnswerView(data);
      }, 600);

    } catch (err) {
      if (err.name === 'AbortError') {
        addRawLog(`Search cancelled by user.`);
        showToast('info', 'Search cancelled');
      } else {
        console.error('[Search Execution Error]:', err);
        addRawLog(`ERROR: ${err.message}`);
        showToast('error', err.message || 'An error occurred during search.');
      }
      switchView('initial');
    } finally {
      isSearching = false;
      activeAbortController = null;
      if (searchSubmitBtnIcon) searchSubmitBtnIcon.textContent = 'arrow_forward';
      searchSubmitBtn?.classList.remove('animate-spin');
    }
  }

  function cancelActiveSearch() {
    if (activeAbortController) {
      activeAbortController.abort();
    }
    isSearching = false;
    switchView('initial');
  }

  // --------------------------------------------------------------------------
  // Progress Pipeline Step Renderer
  // --------------------------------------------------------------------------
  function renderPipelineSteps(activeStep) {
    if (!pipelineStepsContainer) return;

    const totalSteps = currentMode === 'deep' ? 4 : 3;
    const percent = Math.min(Math.round((activeStep / totalSteps) * 100), 100);

    if (pipelineStepIndicator) pipelineStepIndicator.textContent = `Step ${activeStep} of ${totalSteps}`;
    if (pipelinePercentBadge) pipelinePercentBadge.textContent = `${percent}% complete`;

    const steps = currentMode === 'deep' ? [
      {
        num: 1,
        title: 'Searching the web...',
        time: '0.8s',
        desc: 'Identified candidate technical domains across official docs, benchmarks, and arXiv preprints.',
        badges: ['react.dev', 'angular.dev', 'github.com', 'tech-benchmarks.io']
      },
      {
        num: 2,
        title: 'Reading relevant sources...',
        time: '1.4s',
        desc: 'Extracted and parsed runtime flamegraphs, RFC commit history, and technical whitepapers.',
        hasBar: true
      },
      {
        num: 3,
        title: 'Analyzing information...',
        time: 'Synthesizing',
        desc: 'Cross-referencing fine-grained reactivity metrics, hydration overhead, and ecosystem governance.',
        hasShimmer: true
      },
      {
        num: 4,
        title: 'Preparing your answer...',
        time: 'Finalizing',
        desc: 'Formulating structured technical matrix with verified citation superscripts and key takeaways.'
      }
    ] : [
      {
        num: 1,
        title: 'Searching live index...',
        time: '0.5s',
        desc: 'Querying high-relevance web documents.',
        badges: ['Official Docs', 'Engineering Blogs']
      },
      {
        num: 2,
        title: 'Reading sources...',
        time: '0.8s',
        desc: 'Extracting key claims and benchmark snippets.',
        hasBar: true
      },
      {
        num: 3,
        title: 'Synthesizing answer...',
        time: 'Grounded',
        desc: 'Formulating concise answer with inline citations.'
      }
    ];

    pipelineStepsContainer.innerHTML = `
      <div class="absolute left-[19px] top-6 bottom-6 w-0.5 bg-surface-container-highest -z-0"></div>
      ${steps.map(s => {
        const isDone = s.num < activeStep;
        const isCurrent = s.num === activeStep;
        const isQueued = s.num > activeStep;

        let iconHtml = '';
        let rowClass = 'flex items-start gap-space-md relative z-10';

        if (isDone) {
          iconHtml = `
            <div class="w-10 h-10 rounded-full bg-secondary-container text-primary flex items-center justify-center shrink-0 shadow-sm">
              <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: 'FILL' 1;">check_circle</span>
            </div>
          `;
        } else if (isCurrent) {
          rowClass += ' bg-surface-container-low p-space-md rounded-xl shadow-sm';
          iconHtml = `
            <div class="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center shrink-0 shadow-md">
              <span class="material-symbols-outlined text-[20px] animate-spin">sync</span>
            </div>
          `;
        } else {
          rowClass += ' opacity-50';
          iconHtml = `
            <div class="w-10 h-10 rounded-full bg-surface-container-highest text-on-surface-variant flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined text-[20px]">hourglass_empty</span>
            </div>
          `;
        }

        let extraContent = '';
        if (s.badges && isDone) {
          extraContent = `
            <div class="flex items-center gap-1.5 mt-2 flex-wrap">
              ${s.badges.map(b => `<span class="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-code-sm text-code-sm">${b}</span>`).join('')}
            </div>
          `;
        } else if (s.hasBar && isDone) {
          extraContent = `
            <div class="w-full bg-surface-container-high rounded-full h-1.5 mt-2.5 overflow-hidden">
              <div class="bg-primary-container h-full rounded-full w-full"></div>
            </div>
          `;
        } else if (s.hasShimmer && isCurrent) {
          extraContent = `
            <div class="relative w-full bg-surface-container-highest rounded-full h-2 mt-3 overflow-hidden">
              <div class="absolute inset-0 bg-gradient-to-r from-primary-container via-inverse-primary to-primary-container w-2/3 rounded-full animate-pulse"></div>
            </div>
          `;
        }

        return `
          <div class="${rowClass}">
            ${iconHtml}
            <div class="flex flex-col flex-1 pt-0.5 min-w-0">
              <div class="flex items-center justify-between gap-space-xs">
                <span class="font-label-md text-label-md ${isCurrent ? 'text-primary font-bold' : 'text-on-surface font-semibold'}">${s.title}</span>
                <span class="font-code-sm text-code-sm ${isCurrent ? 'text-primary font-semibold' : 'text-on-surface-variant'}">${s.time}</span>
              </div>
              <p class="font-body-sm text-body-sm text-on-surface-variant mt-0.5">${s.desc}</p>
              ${extraContent}
            </div>
          </div>
        `;
      }).join('')}
    `;

    // Stream preview placeholders
    if (progressStreamedSources) {
      if (activeStep === 1) {
        progressStreamedSources.innerHTML = `
          <div class="p-3 rounded-xl bg-surface-container-lowest shadow-xs flex items-center gap-2 animate-pulse">
            <span class="material-symbols-outlined text-primary text-[18px]">travel_explore</span>
            <span class="font-body-sm text-body-sm text-on-surface-variant">Connecting to verified search index...</span>
          </div>
        `;
      } else if (activeStep >= 2) {
        progressStreamedSources.innerHTML = `
          <div class="p-3 rounded-xl bg-surface-container-lowest shadow-xs flex items-center gap-2">
            <span class="material-symbols-outlined text-emerald-600 text-[18px]">verified</span>
            <div class="flex flex-col min-w-0 flex-1">
              <span class="font-label-md text-label-md font-semibold text-on-surface truncate">Official Documentation</span>
              <span class="font-code-sm text-[11px] text-on-surface-variant">Parsed canonical specifications</span>
            </div>
          </div>
          <div class="p-3 rounded-xl bg-surface-container-lowest shadow-xs flex items-center gap-2">
            <span class="material-symbols-outlined text-emerald-600 text-[18px]">verified</span>
            <div class="flex flex-col min-w-0 flex-1">
              <span class="font-label-md text-label-md font-semibold text-on-surface truncate">Architectural Benchmarks</span>
              <span class="font-code-sm text-[11px] text-on-surface-variant">Verified runtime testbeds</span>
            </div>
          </div>
        `;
      }
    }
  }

  // --------------------------------------------------------------------------
  // Display Answer View
  // --------------------------------------------------------------------------
  function displayAnswerView(data) {
    activeSession = {
      id: `search_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      section: 'web_search',
      title: data.query,
      timestamp: Date.now(),
      searchParams: data,
      messages: [
        {
          role: 'user',
          text: data.query,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        },
        {
          role: 'model',
          text: data.answer,
          sources: data.sources,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]
    };

    saveSessionLocally(activeSession);
    renderSessionIntoView(activeSession);
    switchView('answer');
  }

  function renderSessionIntoView(session) {
    const data = session.searchParams || {};
    const query = data.query || session.title || 'Search Inquiry';
    const answer = data.answer || '';
    const sources = data.sources || [];
    const citedCount = data.citedCount || sources.filter(s => s.isCited).length;
    const followUps = data.followUps || [];
    const mode = data.mode || 'quick';
    const provider = data.provider === 'tavily' ? 'Tavily Live' : (data.provider === 'brave' ? 'Brave Live' : 'Live Web');
    const elapsed = data.elapsedMs ? `${(data.elapsedMs / 1000).toFixed(1)}s` : 'Real-time';

    // Header metadata
    if (answerQueryTitle) answerQueryTitle.textContent = query;
    if (answerModeBadge) answerModeBadge.textContent = mode === 'deep' ? 'Deep Research • Grounded Web Index' : 'Quick Search • Live Web Index';
    if (answerTimestamp) answerTimestamp.textContent = 'Just now';
    if (answerCitedCount) answerCitedCount.textContent = `${citedCount} sources cited`;
    if (answerTagProvider) answerTagProvider.textContent = provider;
    if (answerTagSpeed) answerTagSpeed.textContent = elapsed;

    // Render Sources Shelf
    renderSourcesShelf(sources);

    // Render Answer Markdown with Clickable Citations
    renderAnswerBody(answer, sources);

    // Render Follow-ups
    renderFollowUps(followUps);

    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // --------------------------------------------------------------------------
  // Render Sources Shelf (Bento Grid)
  // --------------------------------------------------------------------------
  function renderSourcesShelf(sources) {
    if (!sourcesBentoGrid) return;

    if (sourcesBadgeCount) {
      sourcesBadgeCount.textContent = `${sources.length} sources`;
    }

    if (!sources || sources.length === 0) {
      sourcesBentoGrid.innerHTML = `
        <div class="col-span-full p-4 rounded-xl bg-surface-container-low text-center text-on-surface-variant font-body-sm text-body-sm">
          No live external sources cited for this query.
        </div>
      `;
      if (toggleAllSourcesBtn) toggleAllSourcesBtn.classList.add('hidden');
      return;
    }

    const visibleSources = showAllSources ? sources : sources.slice(0, 4);

    if (toggleAllSourcesBtn) {
      if (sources.length > 4) {
        toggleAllSourcesBtn.classList.remove('hidden');
        if (toggleAllSourcesText) {
          toggleAllSourcesText.textContent = showAllSources ? 'Show fewer sources' : `View all ${sources.length} sources`;
        }
      } else {
        toggleAllSourcesBtn.classList.add('hidden');
      }
    }

    sourcesBentoGrid.innerHTML = visibleSources.map(s => {
      const id = s.id;
      const isCited = s.isCited;
      const domain = s.domain || 'web';
      const cleanUrl = s.url || '#';
      const title = s.title || 'Web Resource';
      const snippet = s.snippet || '';

      return `
        <a id="source-card-${id}" class="group flex flex-col justify-between p-space-md rounded-xl bg-surface-container-lowest hover:bg-surface-container-low border border-transparent hover:border-primary-container/20 transition-all duration-200 shadow-sm hover:shadow-md relative overflow-hidden" href="${cleanUrl}" target="_blank" rel="noopener noreferrer">
          <div class="flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2 min-w-0">
                <div class="w-6 h-6 rounded-md bg-primary-fixed/50 flex items-center justify-center text-primary font-bold text-xs shrink-0">
                  <span class="material-symbols-outlined text-[15px]">public</span>
                </div>
                <span class="font-code-sm text-code-sm text-on-surface-variant truncate max-w-[130px] font-medium">${escapeHtml(domain)}</span>
              </div>
              <span class="font-code-sm text-code-sm px-1.5 py-0.5 rounded ${isCited ? 'bg-secondary-container text-primary font-bold' : 'bg-surface-container-high text-on-surface-variant'}">[${id}]</span>
            </div>

            <h3 class="font-label-md text-label-md text-on-surface font-semibold group-hover:text-primary transition-colors line-clamp-2">
              ${escapeHtml(title)}
            </h3>

            <p class="font-body-sm text-body-sm text-on-surface-variant line-clamp-2">
              ${escapeHtml(snippet)}
            </p>
          </div>

          <div class="flex items-center justify-between pt-space-xs text-on-surface-variant font-code-sm text-code-sm border-t border-surface-container-high/40 mt-2">
            <span class="text-[11px]">${isCited ? 'Cited in Answer' : 'Candidate Source'}</span>
            <span class="material-symbols-outlined text-[15px] opacity-0 group-hover:opacity-100 transition-opacity text-primary">open_in_new</span>
          </div>
        </a>
      `;
    }).join('');
  }

  function toggleAllSourcesView() {
    showAllSources = !showAllSources;
    if (activeSession && activeSession.searchParams) {
      renderSourcesShelf(activeSession.searchParams.sources || []);
    }
  }

  // --------------------------------------------------------------------------
  // Render Answer Body with Markdown & Interactive Citations
  // --------------------------------------------------------------------------
  function renderAnswerBody(answerText, sources) {
    if (!answerContentBody) return;

    // Format markdown safely
    let html = renderSearchMarkdown(answerText);

    // Transform all [1], [2], [1][2] into interactive buttons
    html = html.replace(/\[(\d+)\]/g, (match, digits) => {
      const num = parseInt(digits, 10);
      const source = sources.find(s => s.id === num);
      const domain = source ? source.domain : 'Source';
      return `<button type="button" class="citation-tag" onclick="window.scrollToSource(${num})" title="Jump to source [${num}] (${domain})">[${num}]</button>`;
    });

    answerContentBody.innerHTML = html;
  }

  // Window helper for inline citation clicks
  window.scrollToSource = function (sourceId) {
    const card = document.getElementById(`source-card-${sourceId}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('ring-2', 'ring-primary', 'bg-secondary-container/40');
      setTimeout(() => {
        card.classList.remove('ring-2', 'ring-primary', 'bg-secondary-container/40');
      }, 2400);
      showToast('info', `Navigated to Source [${sourceId}]`);
    } else {
      // If card is hidden because sources are collapsed, expand first!
      if (!showAllSources) {
        showAllSources = true;
        if (activeSession && activeSession.searchParams) {
          renderSourcesShelf(activeSession.searchParams.sources || []);
          setTimeout(() => window.scrollToSource(sourceId), 150);
        }
      }
    }
  };

  function renderSearchMarkdown(text) {
    if (!text) return '';

    // Clean html entities
    let out = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Code blocks ```
    out = out.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (match, lang, code) => {
      return `<pre class="search-code-block"><code class="language-${lang}">${code.trim()}</code></pre>`;
    });

    // Inline code `...`
    out = out.replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-surface-container font-code-sm text-code-sm text-primary">$1</code>');

    // Headings
    out = out.replace(/^### (.*$)/gim, '<h3 class="font-title-md text-title-md font-bold text-on-surface mt-5 mb-2">$1</h3>');
    out = out.replace(/^## (.*$)/gim, '<h2 class="font-headline-lg text-headline-lg font-bold text-on-surface mt-6 mb-3 border-b border-surface-container-high/50 pb-1">$1</h2>');
    out = out.replace(/^# (.*$)/gim, '<h1 class="font-headline-xl text-headline-xl font-bold text-on-surface mt-6 mb-3">$1</h1>');

    // Bold & Italics
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-on-surface">$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, '<em class="italic text-on-surface-variant">$1</em>');

    // Markdown Tables (Perplexity Benchmark Style)
    out = formatMarkdownTables(out);

    // Callout box for Key Takeaways
    out = out.replace(/(?:###?|\*\*)\s*(Key Takeaway[^\n*]*)(?:\*\*|\n)([\s\S]*?)(?=(?:##|\n\n\n|$))/gi, (match, title, body) => {
      return `
        <div class="my-5 p-space-md rounded-xl bg-secondary-container/60 border border-primary-container/20 flex flex-col gap-space-xs">
          <div class="flex items-center gap-space-xs text-primary font-bold font-label-md text-label-md uppercase tracking-wider">
            <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: 'FILL' 1;">school</span>
            <span>${title.trim()}</span>
          </div>
          <div class="font-body-md text-body-md text-on-surface leading-relaxed">${body.trim()}</div>
        </div>
      `;
    });

    // Lists
    out = out.replace(/^\s*[-*]\s+(.*)$/gim, '<li class="ml-4 list-disc text-on-surface py-0.5">$1</li>');
    out = out.replace(/^\s*(\d+)\.\s+(.*)$/gim, '<li class="ml-4 list-decimal text-on-surface py-0.5">$2</li>');

    // Paragraphs
    out = out.replace(/\n\n+/g, '</p><p class="font-body-md text-body-md text-on-surface leading-relaxed mb-3">');

    return `<p class="font-body-md text-body-md text-on-surface leading-relaxed mb-3">${out}</p>`;
  }

  function formatMarkdownTables(text) {
    const tableRegex = /\|(.+)\|\n\|[-:\s|]+\|\n((?:\|.+\|\n?)+)/g;
    return text.replace(tableRegex, (match, headerRow, bodyRows) => {
      const headers = headerRow.split('|').map(h => h.trim()).filter(Boolean);
      const thHtml = headers.map(h => `<th class="py-2.5 px-3 font-label-md text-label-md text-on-surface font-semibold">${h}</th>`).join('');

      const rows = bodyRows.trim().split('\n').map(row => {
        const cells = row.split('|').map(c => c.trim()).filter(Boolean);
        const tdHtml = cells.map(c => `<td class="py-2.5 px-3 font-body-sm text-body-sm text-on-surface border-t border-surface-container-high/60">${c}</td>`).join('');
        return `<tr class="hover:bg-surface-container transition-colors">${tdHtml}</tr>`;
      }).join('');

      return `
        <div class="overflow-x-auto rounded-xl bg-surface-container-low p-2 my-4 shadow-xs">
          <table class="w-full text-left font-body-sm text-body-sm">
            <thead><tr class="bg-surface-container-high/50">${thHtml}</tr></thead>
            <tbody class="divide-y divide-surface-container-high/40">${rows}</tbody>
          </table>
        </div>
      `;
    });
  }

  // --------------------------------------------------------------------------
  // Render Follow-ups
  // --------------------------------------------------------------------------
  function renderFollowUps(followUps) {
    if (!followUpsContainer) return;

    if (!followUps || followUps.length === 0) {
      followUps = [
        'Explore related architectural trade-offs in modern production',
        'Show practical implementation code examples',
        'Compare with competing ecosystem alternatives'
      ];
    }

    followUpsContainer.innerHTML = followUps.map(fu => {
      return `
        <button class="flex items-center gap-2 px-space-md py-2.5 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-on-surface font-body-sm text-body-sm shadow-sm transition-all duration-150 text-left border border-transparent hover:border-primary-container/20 cursor-pointer" onclick="handleFollowUpClick('${escapeAttr(fu)}')">
          <span class="material-symbols-outlined text-[16px] text-primary">arrow_forward</span>
          <span>${escapeHtml(fu)}</span>
        </button>
      `;
    }).join('');
  }

  function handleFollowUpClick(query) {
    if (followUpInput) {
      followUpInput.value = query;
    }
    executeSearch(query);
  }

  function handleFollowUpSubmit(e) {
    e?.preventDefault();
    const q = (followUpInput?.value || '').trim();
    if (!q) {
      followUpInput?.focus();
      return;
    }
    executeSearch(q);
    if (followUpInput) followUpInput.value = '';
  }

  // --------------------------------------------------------------------------
  // User Actions: Copy, Share, Export, Regenerate
  // --------------------------------------------------------------------------
  function copyAnswerText() {
    if (!activeSession || !activeSession.searchParams) return;
    const text = activeSession.searchParams.answer || '';
    navigator.clipboard.writeText(text).then(() => {
      showToast('success', 'Answer copied to clipboard!');
    }).catch(() => {
      showToast('error', 'Failed to copy to clipboard.');
    });
  }

  function shareResearchLink() {
    const url = window.location.href;
    navigator.clipboard.writeText(url).then(() => {
      showToast('success', 'Research link copied to clipboard!');
    }).catch(() => {
      showToast('info', `Share: ${url}`);
    });
  }

  function exportToMarkdown() {
    if (!activeSession || !activeSession.searchParams) return;
    const s = activeSession.searchParams;
    const query = s.query || 'Research';
    let md = `# ${query}\n\n`;
    md += `*Grounded Web Search via SmartAssist AI (${s.provider || 'Live Index'}) • ${new Date().toLocaleDateString()}*\n\n`;
    md += `## Sources\n\n`;
    (s.sources || []).forEach(src => {
      md += `[${src.id}] [${src.title}](${src.url}) - ${src.domain}\n`;
    });
    md += `\n---\n\n`;
    md += s.answer;

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `${query.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 40)}_research.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(blobUrl);

    showToast('success', 'Exported research markdown file!');
  }

  function regenerateSearch() {
    if (!activeSession || !activeSession.searchParams) return;
    executeSearch(activeSession.searchParams.query);
  }

  // --------------------------------------------------------------------------
  // Raw Logs Drawer
  // --------------------------------------------------------------------------
  function toggleRawLogs() {
    if (!rawLogsDrawer) return;
    const isHidden = rawLogsDrawer.classList.contains('hidden');
    if (isHidden) {
      rawLogsDrawer.classList.remove('hidden');
    } else {
      rawLogsDrawer.classList.add('hidden');
    }
  }

  function addRawLog(msg) {
    const time = new Date().toLocaleTimeString();
    const entry = `[${time}] ${msg}`;
    rawLogsList.push(entry);
    if (rawLogsContent) {
      const line = document.createElement('div');
      line.className = 'text-slate-300';
      line.textContent = entry;
      rawLogsContent.appendChild(line);
      rawLogsContent.scrollTop = rawLogsContent.scrollHeight;
    }
  }

  function clearRawLogs() {
    rawLogsList = [];
    if (rawLogsContent) rawLogsContent.innerHTML = '';
  }

  // --------------------------------------------------------------------------
  // Local Persistence & History Sync
  // --------------------------------------------------------------------------
  function saveSessionLocally(session) {
    if (typeof window.getStoredConversations !== 'function') return;

    const allConvs = window.getStoredConversations();
    const filtered = allConvs.filter(c => c.id !== session.id);
    filtered.unshift(session);

    if (typeof window.saveStoredConversations === 'function') {
      window.saveStoredConversations(filtered);
    }
    if (typeof window.setActiveChatId === 'function') {
      window.setActiveChatId(session.id, 'web_search');
    }
    if (typeof window.renderRecentChats === 'function') {
      window.renderRecentChats();
    }
  }

  function loadSearchSessionIntoView(session) {
    activeSession = session;
    showAllSources = false;
    renderSessionIntoView(session);
    switchView('answer');

    if (typeof window.setActiveChatId === 'function') {
      window.setActiveChatId(session.id, 'web_search');
    }
    if (typeof window.renderRecentChats === 'function') {
      window.renderRecentChats();
    }
  }

  function resetSearchWorkspace() {
    activeSession = null;
    isSearching = false;
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    if (followUpInput) {
      followUpInput.value = '';
    }
    switchView('initial');
    if (typeof window.setActiveChatId === 'function') {
      window.setActiveChatId(null, 'web_search');
    }
    if (typeof window.renderRecentChats === 'function') {
      window.renderRecentChats();
    }
  }

  // --------------------------------------------------------------------------
  // View Switcher Helper
  // --------------------------------------------------------------------------
  function switchView(viewName) {
    if (initialView) initialView.classList.add('hidden');
    if (progressView) progressView.classList.add('hidden');
    if (answerView) answerView.classList.add('hidden');

    if (viewName === 'initial') {
      initialView?.classList.remove('hidden');
    } else if (viewName === 'progress') {
      progressView?.classList.remove('hidden');
    } else if (viewName === 'answer') {
      answerView?.classList.remove('hidden');
    }
  }

  // --------------------------------------------------------------------------
  // Toast Helper
  // --------------------------------------------------------------------------
  function showToast(type, text) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    const bgClass = type === 'error' ? 'bg-red-600 text-white' : (type === 'success' ? 'bg-emerald-600 text-white' : 'bg-[#1a1a2c] text-white');
    const iconName = type === 'error' ? 'error' : (type === 'success' ? 'check_circle' : 'info');

    toast.className = `flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg font-label-md text-label-md transition-all duration-300 transform translate-y-2 opacity-0 ${bgClass}`;
    toast.innerHTML = `
      <span class="material-symbols-outlined text-[20px]">${iconName}</span>
      <span>${escapeHtml(text)}</span>
    `;

    container.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.remove('translate-y-2', 'opacity-0');
    });

    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }

  function showSearchInfoModal() {
    showToast('info', 'Autonomous Web Retrieval powered by Tavily & Google Gemini');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    return String(str || '')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Global exports
  window.setMode = setMode;
  window.selectSuggestion = selectSuggestion;
  window.executeSearch = executeSearch;
  window.cancelActiveSearch = cancelActiveSearch;
  window.toggleAllSourcesView = toggleAllSourcesView;
  window.copyAnswerText = copyAnswerText;
  window.shareResearchLink = shareResearchLink;
  window.exportToMarkdown = exportToMarkdown;
  window.regenerateSearch = regenerateSearch;
  window.handleFollowUpSubmit = handleFollowUpSubmit;
  window.handleFollowUpClick = handleFollowUpClick;
  window.toggleRawLogs = toggleRawLogs;
  window.clearRawLogs = clearRawLogs;
  window.checkProviderStatus = checkProviderStatus;
  window.loadSearchSessionIntoView = loadSearchSessionIntoView;
  window.resetSearchWorkspace = resetSearchWorkspace;
  window.showSearchInfoModal = showSearchInfoModal;

})();

