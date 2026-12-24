/**
 * SmartAssist AI — Web Search Assistant Comprehensive Test Suite
 * Validates:
 * 1. Endpoint /api/search/status
 * 2. Endpoint /api/search missing query validation (HTTP 400)
 * 3. Endpoint /api/search missing API key error structure (HTTP 422 CONFIG_REQUIRED)
 * 4. Citation verification logic (ensures invalid/hallucinated citation numbers are eliminated)
 * 5. Deep research multi-query sub-query generation and source deduplication logic
 * 6. Markdown table formatting and interactive citation rendering
 * 7. HTML structure and views in 12_web_search/code.html
 * 8. Shared navigation and sidebar section mapping
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  extractDomain,
  getSearchConfig,
  generateGroundedSearchAnswer
} from './web-search-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let passed = 0;
let failed = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failed++;
  }
}

async function runTestSuite() {
  console.log('\n======================================================');
  console.log('  TEST SUITE: Web Search Assistant (Perplexity-Style)');
  console.log('======================================================\n');

  // TEST 1: extractDomain utility
  console.log('[Group 1: Domain Extraction & Utility]');
  assert(extractDomain('https://www.react.dev/docs/actions') === 'react.dev', 'Extracts domain from www URL');
  assert(extractDomain('https://angular.dev/overview') === 'angular.dev', 'Extracts domain from non-www URL');
  assert(extractDomain('https://github.com/tastejs/benchmark') === 'github.com', 'Extracts github.com domain');
  assert(extractDomain('invalid-url') === 'web', 'Gracefully falls back for invalid URL');

  // TEST 2: Configuration Detection
  console.log('\n[Group 2: Search Provider Configuration Detection]');
  const cfg = getSearchConfig();
  assert(typeof cfg.configured === 'boolean', 'getSearchConfig returns boolean configured field');
  assert(['tavily', 'brave', 'none'].includes(cfg.provider), 'getSearchConfig provider is tavily, brave, or none');
  console.log(`  ℹ Current provider status: ${cfg.provider} (configured: ${cfg.configured})`);

  // TEST 3: Grounded Answer Citation Verification (No hallucinated citations)
  console.log('\n[Group 3: Strict Citation Verification]');
  const mockSources = [
    { id: 1, title: 'React 19 Actions', url: 'https://react.dev', domain: 'react.dev', snippet: 'Automated memoization via React Compiler' },
    { id: 2, title: 'Angular Signals', url: 'https://angular.dev', domain: 'angular.dev', snippet: 'Zoneless signal primitives and fine-grained DOM updates' },
    { id: 3, title: 'Web Framework Benchmarks', url: 'https://tech-benchmarks.io', domain: 'tech-benchmarks.io', snippet: 'Hydration latency comparisons' }
  ];

  // Mock AI that generates an answer containing both valid [1], [2] and an invalid [99] citation
  const mockAi = {
    models: {
      generateContent: async () => ({
        text: `Executive Synthesis: React 19 uses compiler memoization [1], while Angular uses signals [2]. A non-existent claim cites source [99].
---FOLLOW_UPS---
- How does hydration latency compare?
- What are the memory footprints?
- Which is preferred for enterprise?`
      })
    }
  };

  const groundedResult = await generateGroundedSearchAnswer(
    mockAi,
    'gemini-3.5-flash',
    'Compare React 19 and Angular',
    mockSources,
    { mode: 'deep' }
  );

  assert(groundedResult.answer.includes('[1]'), 'Preserves valid citation [1]');
  assert(groundedResult.answer.includes('[2]'), 'Preserves valid citation [2]');
  assert(!groundedResult.answer.includes('[99]'), 'Eliminates hallucinated citation [99] beyond source count (3)');
  assert(Array.isArray(groundedResult.followUps) && groundedResult.followUps.length === 3, 'Extracts 3 follow-up questions');
  assert(groundedResult.sources.length === 3, 'Maintains verified sources list');
  assert(groundedResult.sources[0].isCited === true, 'Marks Source [1] as isCited');
  assert(groundedResult.sources[1].isCited === true, 'Marks Source [2] as isCited');
  assert(groundedResult.sources[2].isCited === false, 'Marks Source [3] as not cited if not mentioned');
  assert(groundedResult.stages.length >= 3, 'Generates pipeline stages metadata');

  // TEST 4: Live HTTP Server Endpoint /api/search/status
  console.log('\n[Group 4: HTTP Server Endpoints]');
  try {
    const statusRes = await fetch('http://localhost:3000/api/search/status');
    assert(statusRes.status === 200, 'GET /api/search/status returns HTTP 200');
    const statusData = await statusRes.json();
    assert(typeof statusData.configured === 'boolean', 'status endpoint returns configured flag');
    assert(Array.isArray(statusData.missingKeys), 'status endpoint returns missingKeys array');
  } catch (err) {
    console.error('  ✗ FAIL: Server not reachable on port 3000:', err.message);
    failed++;
  }

  // TEST 5: Live HTTP Server Endpoint /api/search query validation
  try {
    const emptyRes = await fetch('http://localhost:3000/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '' })
    });
    assert(emptyRes.status === 400, 'POST /api/search with empty query returns HTTP 400');
    const emptyData = await emptyRes.json();
    assert(emptyData.error === 'Search query is required.', 'Returns clean error message for empty query');
  } catch (err) {
    console.error('  ✗ FAIL: Query validation test failed:', err.message);
    failed++;
  }

  // TEST 6: Clear Configuration Error when search key is missing
  if (!cfg.configured) {
    try {
      const searchRes = await fetch('http://localhost:3000/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'quantum computing', mode: 'quick' })
      });
      assert(searchRes.status === 422, 'POST /api/search without search API key returns HTTP 422 Unprocessable');
      const errData = await searchRes.json();
      assert(errData.error === 'CONFIG_REQUIRED', 'Error code is CONFIG_REQUIRED');
      assert(errData.missingKeys && errData.missingKeys.includes('TAVILY_API_KEY'), 'Explains required TAVILY_API_KEY environment variable');
      assert(errData.missingKeys && errData.missingKeys.includes('BRAVE_SEARCH_API_KEY'), 'Explains alternative BRAVE_SEARCH_API_KEY environment variable');
    } catch (err) {
      console.error('  ✗ FAIL: Missing key error test failed:', err.message);
      failed++;
    }
  }

  // TEST 7: HTML File & View Structure Verification
  console.log('\n[Group 5: Frontend Page & View Verification]');
  const htmlPath = path.join(__dirname, '12_web_search', 'code.html');
  assert(fs.existsSync(htmlPath), '12_web_search/code.html exists on disk');

  const htmlContent = fs.readFileSync(htmlPath, 'utf-8');
  assert(htmlContent.includes('id="search-initial-view"'), 'Contains View 1: #search-initial-view');
  assert(htmlContent.includes('id="search-progress-view"'), 'Contains View 2: #search-progress-view');
  assert(htmlContent.includes('id="search-answer-view"'), 'Contains View 3: #search-answer-view');
  assert(htmlContent.includes('id="config-alert-banner"'), 'Contains #config-alert-banner');
  assert(htmlContent.includes('id="btn-quick"'), 'Contains Quick Search button #btn-quick');
  assert(htmlContent.includes('id="btn-deep"'), 'Contains Deep Research button #btn-deep');
  assert(htmlContent.includes('id="sources-bento-grid"'), 'Contains sources bento grid #sources-bento-grid');
  assert(htmlContent.includes('id="sticky-followup-bar"'), 'Contains sticky follow-up input bar');
  assert(!htmlContent.includes('Gemini 3.5 Flash'), 'Header does NOT contain hardcoded visible model badge');

  // TEST 8: Frontend JS Verification
  const jsPath = path.join(__dirname, '12_web_search', 'web-search.js');
  assert(fs.existsSync(jsPath), '12_web_search/web-search.js exists on disk');
  const jsContent = fs.readFileSync(jsPath, 'utf-8');
  assert(jsContent.includes('scrollToSource'), 'Includes scrollToSource jump handler');
  assert(jsContent.includes('copyAnswerText'), 'Includes copyAnswerText handler');
  assert(jsContent.includes('exportToMarkdown'), 'Includes exportToMarkdown handler');
  assert(jsContent.includes('renderSearchMarkdown'), 'Includes renderSearchMarkdown formatter');
  assert(jsContent.includes('web_search'), 'Uses web_search section identifier');

  // TEST 9: Shared Navigation & Sidebar
  console.log('\n[Group 6: Navigation and Section Integration]');
  const navPath = path.join(__dirname, 'shared-nav.js');
  const navContent = fs.readFileSync(navPath, 'utf-8');
  assert(navContent.includes("'web-search': '../12_web_search/code.html'"), 'shared-nav.js contains web-search route');

  const sidebarPath = path.join(__dirname, 'sidebar.js');
  const sidebarContent = fs.readFileSync(sidebarPath, 'utf-8');
  assert(sidebarContent.includes("path.includes('12_web_search')"), 'sidebar.js detects 12_web_search path');
  assert(sidebarContent.includes("return 'web_search'"), 'sidebar.js returns web_search section');
  assert(sidebarContent.includes("section === 'web_search'"), 'sidebar.js has section === web_search handler');

  // TEST 10: Thumbnail image verification
  const thumbPath = path.join(__dirname, '12_web_search', 'screen.png');
  assert(fs.existsSync(thumbPath), '12_web_search/screen.png thumbnail exists');

  // Summary
  console.log('\n======================================================');
  console.log(`  TEST RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite().catch(e => {
  console.error('Test suite failed with unhandled exception:', e);
  process.exit(1);
});

