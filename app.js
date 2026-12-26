(() => {
  'use strict';

  // Preserve original whole-pixel chart sizes after Chart.js changed retinaScale.
  // https://github.com/chartjs/Chart.js/blob/v4.6.1/src/helpers/helpers.dom.ts#L207-L244
  class IntegerSizePlatform extends Chart.DomPlatform {
    getMaximumSize(canvas, width, height, aspectRatio) {
      const size = super.getMaximumSize(canvas, width, height, aspectRatio);
      const ratio = this.getDevicePixelRatio();
      this.bitmapWidth = Math.floor(size.width * ratio);
      this.bitmapHeight = Math.floor(size.height * ratio);
      return { width: Math.floor(size.width), height: Math.floor(size.height) };
    }

    restoreBitmapSize(chart) {
      const canvas = chart.canvas;
      if (canvas.width === this.bitmapWidth && canvas.height === this.bitmapHeight) return;
      // The original renderer sized the bitmap before flooring the CSS dimensions.
      canvas.width = this.bitmapWidth;
      canvas.height = this.bitmapHeight;
      const ratio = chart.currentDevicePixelRatio;
      chart.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
  }

  const defaults = {
    t: 10,
    l: 7,
    N: 50000,
    seed: null,
    showSinglePreview: true,
    useExtendedFormula: false,
    lang: 'cs'
  };

  const maxVisualNeedles = 250;
  const moduleCode = typeof buffonWasm === 'string' ? buffonWasm : null;
  const simulateBatch = createSimulator(moduleCode);
  const targetAnimationFrames = 200;
  const observeChartVisibility = typeof IntersectionObserver === 'function';
  const visibleCharts = new WeakSet();

  const translations = {
    cs: {
      pageTitle: 'Buffonův simulátor jehly',
      skipLink: 'Přejít na kalkulačku',
      langSwitchAria: 'Přepnout jazyk',
      appTitle: 'Buffonův simulátor jehly',
      appSubtitle: 'Interaktivní kalkulačka a Monte Carlo simulace',
      languageLabel: 'Jazyk',
      inputsTitle: 'Parametry experimentu',
      lineDistanceLabel: 'Vzdálenost přímek t',
      needleLengthLabel: 'Délka jehly l',
      throwsLabel: 'Počet hodů N',
      seedLabel: 'Seed generátoru (volitelné)',
      seedPlaceholder: 'prázdné = Math.random',
      previewToggleLabel: 'Zobrazit náhled jednoho hodu',
      extendedToggleLabel: 'Použít rozšířený vzorec pro l > t',
      extendedNote: 'Rozšířený vzorec se použije jen pro l > t.',
      startBtn: 'Start',
      pauseBtn: 'Pauza',
      resumeBtn: 'Pokračovat',
      resetBtn: 'Reset',
      outputsTitle: 'Výsledky simulace',
      pTheoryLabel: 'Teoretická pravděpodobnost',
      intersectionsLabel: 'Průsečíky K',
      pHatLabel: 'Empirická pravděpodobnost',
      piHatLabel: 'Odhad π',
      absErrorLabel: 'Absolutní chyba',
      relErrorLabel: 'Relativní chyba',
      ciLowLabel: 'CI dolní (95 %)',
      ciHighLabel: 'CI horní (95 %)',
      piCiLowLabel: 'Dolní mez CI pro π',
      piCiHighLabel: 'Horní mez CI pro π',
      piCiWidthLabel: 'Šířka CI pro π',
      zTestLabel: 'z-test (P_hat vs P_theory)',
      ciNeedN: 'Pro normální aproximaci CI je potřeba N_done >= 30.',
      ciShown: '95% interval spolehlivosti (normální aproximace).',
      progressLabel: 'Postup',
      analysisTitle: 'Analýza konvergence',
      piChartTitle: 'π_hat podle počtu hodů',
      errorChartTitle: '|π_hat − π| podle počtu hodů',
      piChartTitleProb: 'P_hat podle počtu hodů',
      errorChartTitleProb: '|P_hat − P_theory| podle počtu hodů',
      piChartNote: 'Křivka ukazuje, jak se s přibývajícími hody stabilizuje odhad hodnoty <code>π</code>.',
      piChartNoteProb: 'Křivka ukazuje, jak se s přibývajícími hody stabilizuje odhad pravděpodobnosti průsečíku <code>P_hat</code>.',
      errorChartNote: 'Graf ukazuje, o kolik se aktuální odhad liší od skutečné hodnoty.',
      errorChartNoteProb: 'Graf ukazuje absolutní odchylku <code>P_hat</code> od <code>P_theory</code>.',
      ciWidthChartTitle: 'Šířka intervalu spolehlivosti pro π_hat',
      ciWidthChartNote: 'Menší šířka 95% intervalu spolehlivosti znamená přesnější odhad.',
      pDiffChartTitle: 'Rozdíl P_hat a P_theory podle počtu hodů',
      pDiffChartNote: 'Hodnoty blízké nule znamenají dobrou shodu simulace s teorií.',
      convChartTitle: 'Log-log pohled na konvergenci chyby',
      convChartNote: 'Sklon blízký −0,5 odpovídá typické Monte Carlo konvergenci <code>O(1/√N)</code>.',
      finalDeviationsTitle: 'Konečné odchylky',
      devPHatLabel: 'P_hat - P_theory',
      devPiAbsLabel: 'Absolutní chyba π_hat',
      devPiRelLabel: 'Relativní chyba π_hat',
      methodologyTitle: 'Metodika a limity',
      methodologyMonteCarlo: 'Monte Carlo odhad konverguje pomalu; chyba typicky klesá jako <code>O(1/sqrt(N))</code>.',
      methodologyPiHat: '<code>pi_hat</code> je validní odhad pouze pro <code>l <= t</code>.',
      methodologyCi: 'Intervaly spolehlivosti a z-test používají normální aproximaci.',
      methodologyStability: 'Při malém počtu průsečíků může být odhad nestabilní.',
      vizTitle: 'Vizualizace hodů',
      theoryTitle: 'Teorie',
      theoryCond: 'Podmínka průsečíku: <code>x <= (l/2) * sin(theta)</code>',
      theoryVars: 'Proměnné: <code>x in [0, t/2]</code>, <code>theta in [0, pi/2]</code>',
      theoryProcess: 'V každém hodu se náhodně vylosuje <code>theta</code> a <code>x</code>, ověří se průsečík a aktualizuje se <code>K</code>.',
      theoryCounts: '<code>N_done</code> je počet provedených hodů, <code>K</code> je počet průsečíků.',
      theoryPhat: '<code>P_hat = K / N_done</code> je empirický odhad pravděpodobnosti průsečíku.',
      theoryShort: 'Pro <code>l <= t</code>: <code>P = (2l)/(pi t)</code>',
      theoryLong: 'Pro <code>l > t</code>: <code>P = (2/pi) * ((l/t) - sqrt((l/t)^2 - 1) + arccos(t/l))</code>',
      theoryPi: 'Pro <code>l <= t</code>: <code>pi_hat = (2l * N_done) / (t * K)</code> při <code>K > 0</code>',
      theoryPiUse: '<code>pi_hat</code> má smysl pouze pro <code>l <= t</code>.',
      theoryErrors: 'Chyby: <code>|pi_hat - pi|</code> a <code>|pi_hat - pi| / pi</code>.',
      footerText: 'BuffonCalc — statická aplikace pro výuku pravděpodobnosti',
      repoLinkText: 'Repozitář',
      ready: 'Připraveno.',
      clamped: 'Některé neplatné hodnoty byly upraveny do povoleného rozsahu.',
      extendedDisabled: 'Rozšířený vzorec je vypnutý: P_theory není pro l > t dostupná.',
      piOnlyForShort: 'π_hat platí jen pro l <= t',
      notEnoughIntersections: 'zatím málo průsečíků',
      runAnimated: 'Simulace běží…',
      doneAnimated: 'Simulace dokončena.',
      paused: 'Simulace pozastavena.',
      resumed: 'Simulace obnovena.',
      resetDone: 'Stav resetován.',
      previewHint: 'Zapněte náhled nebo spusťte simulaci.',
      lastThrowHit: 'Poslední hod: průsečík',
      lastThrowMiss: 'Poslední hod: bez průsečíku',
      xAxisLabel: 'N_done',
      xAxisLogLabel: 'log10(N_done)',
      yAxisPiLabel: 'π_hat',
      yAxisProbLabel: 'P_hat',
      yAxisPiErrorLabel: '|π_hat - π|',
      yAxisProbErrorLabel: '|P_hat - P_theory|',
      yAxisPiCiWidthLabel: 'šířka 95% CI pro π_hat',
      yAxisPDiffLabel: 'P_hat - P_theory',
      yAxisLogErrorLabel: 'log10(chyby)',
      seriesPiLabel: 'π_hat',
      seriesProbLabel: 'P_hat',
      seriesPiErrorLabel: '|π_hat - π|',
      seriesProbErrorLabel: '|P_hat - P_theory|',
      seriesPiCiWidthLabel: 'šířka 95% CI pro π_hat',
      seriesPDiffLabel: 'P_hat - P_theory',
      seriesConvLabel: 'log-log chyba',
      keepNeedlesLabel: 'Zobrazit stopu posledních jehel',
      stepModeOff: 'Krokový režim: VYPNUTO',
      stepModeOn: 'Krokový režim: ZAPNUTO',
      stepIdle: 'Krokový režim je zapnutý. Start provede simulaci po jednotlivých hodech.',
      stepThrow: 'Krok',
      slopeText: 'Odhad sklonu log-log: ',
      zReject: 'zamítá H0 (p<0,05)',
      zKeep: 'nezamítá H0 (p>=0,05)'
    },
    en: {
      pageTitle: "Buffon's Needle Simulator",
      skipLink: 'Skip to calculator',
      langSwitchAria: 'Switch language',
      appTitle: "Buffon's Needle Simulator",
      appSubtitle: 'Interactive calculator and Monte Carlo simulation',
      languageLabel: 'Language',
      inputsTitle: 'Experiment parameters',
      lineDistanceLabel: 'Line distance t',
      needleLengthLabel: 'Needle length l',
      throwsLabel: 'Throws N',
      seedLabel: 'RNG seed (optional)',
      seedPlaceholder: 'empty = Math.random',
      previewToggleLabel: 'Show single throw preview',
      extendedToggleLabel: 'Use extended formula when l > t',
      extendedNote: 'Extended formula is used only for l > t.',
      startBtn: 'Start',
      pauseBtn: 'Pause',
      resumeBtn: 'Resume',
      resetBtn: 'Reset',
      outputsTitle: 'Simulation results',
      pTheoryLabel: 'Theoretical probability',
      intersectionsLabel: 'Intersections K',
      pHatLabel: 'Empirical probability',
      piHatLabel: 'Estimate π',
      absErrorLabel: 'Absolute error',
      relErrorLabel: 'Relative error',
      ciLowLabel: 'CI low (95%)',
      ciHighLabel: 'CI high (95%)',
      piCiLowLabel: 'Lower CI bound for pi_hat',
      piCiHighLabel: 'Upper CI bound for pi_hat',
      piCiWidthLabel: 'CI width for pi_hat',
      zTestLabel: 'z-test (P_hat vs P_theory)',
      ciNeedN: 'Needs N_done >= 30 for normal approximation CI.',
      ciShown: '95% confidence interval (normal approximation).',
      progressLabel: 'Progress',
      analysisTitle: 'Convergence analysis',
      piChartTitle: 'pi_hat over throws',
      errorChartTitle: '|pi_hat - pi| over throws',
      piChartTitleProb: 'P_hat over throws',
      errorChartTitleProb: '|P_hat - P_theory| over throws',
      piChartNote: 'This curve shows how the estimate of pi stabilizes as throws accumulate. If <code>l > t</code> or <code>pi_hat</code> is not available yet, the chart tracks the intersection probability estimate <code>P_hat</code> instead.',
      piChartNoteProb: 'This curve shows how the intersection probability estimate <code>P_hat</code> stabilizes as throws accumulate. It can be compared directly with the theoretical value from Buffon\'s needle formula.',
      errorChartNote: 'This chart shows how far the current estimate is from the target value. A downward trend means the simulation is converging.',
      errorChartNoteProb: 'This chart shows the absolute gap between the empirical probability <code>P_hat</code> and the theoretical value <code>P_theory</code>. The closer the curve is to zero, the better the simulation matches theory.',
      ciWidthChartTitle: 'Confidence interval width for pi_hat',
      ciWidthChartNote: 'This chart shows uncertainty in <code>pi_hat</code>. A narrower 95% confidence interval means a more precise estimate.',
      pDiffChartTitle: 'P_hat minus P_theory over throws',
      pDiffChartNote: 'Tracks the gap between the simulated intersection probability and the theoretical value. Values near zero indicate good agreement with theory.',
      convChartTitle: 'Log-log view of error convergence',
      convChartNote: 'With both axes on a logarithmic scale, it is easier to see how fast the error shrinks. A slope near -0.5 matches typical Monte Carlo convergence <code>O(1/sqrt(N))</code>.',
      finalDeviationsTitle: 'Final deviations',
      devPHatLabel: 'P_hat - P_theory',
      devPiAbsLabel: 'Absolute error of pi_hat',
      devPiRelLabel: 'Relative error of pi_hat',
      methodologyTitle: 'Methodology and limits',
      methodologyMonteCarlo: 'Monte Carlo estimation converges slowly; the error typically decreases roughly like <code>O(1/sqrt(N))</code>.',
      methodologyPiHat: '<code>pi_hat</code> is a valid estimator only for <code>l <= t</code>.',
      methodologyCi: 'Confidence intervals and the z-test use a normal approximation, which is more reliable for larger <code>N_done</code>.',
      methodologyStability: 'With few intersections, the estimate can be unstable and the intervals can be wide.',
      vizTitle: 'Throw visualization',
      theoryTitle: 'Theory',
      theoryCond: 'Intersection condition: <code>x <= (l/2) * sin(theta)</code>',
      theoryVars: 'Variables: <code>x in [0, t/2]</code>, <code>theta in [0, pi/2]</code>',
      theoryProcess: 'Simulation flow: each throw samples random <code>theta</code> and <code>x</code>, checks the intersection condition, and updates the counter <code>K</code>.',
      theoryCounts: '<code>N_done</code> is the number of completed throws, <code>K</code> is the number of intersections.',
      theoryPhat: '<code>P_hat = K / N_done</code> is the empirical estimate of intersection probability from simulation.',
      theoryShort: 'For <code>l <= t</code>: <code>P = (2l)/(pi t)</code>',
      theoryLong: 'For <code>l > t</code>: <code>P = (2/pi) * ((l/t) - sqrt((l/t)^2 - 1) + arccos(t/l))</code>',
      theoryPi: 'For <code>l <= t</code>, estimator: <code>pi_hat = (2l * N_done) / (t * K)</code> when <code>K > 0</code>',
      theoryPiUse: '<code>pi_hat</code> is the simulation estimate of <code>pi</code> and is meaningful only for <code>l <= t</code>.',
      theoryErrors: 'Errors: <code>abs error = |pi_hat - pi|</code>, <code>rel error = |pi_hat - pi| / pi</code>. As <code>N_done</code> grows, the estimate usually stabilizes.',
      footerText: 'BuffonCalc - static app for probability education',
      repoLinkText: 'Repository',
      ready: 'Ready.',
      clamped: 'Some invalid values were clamped to allowed ranges.',
      extendedDisabled: 'Extended formula disabled: P_theory unavailable for l > t.',
      piOnlyForShort: 'pi_hat only valid for l <= t',
      notEnoughIntersections: 'not enough intersections yet',
      runAnimated: 'Running animated simulation...',
      doneAnimated: 'Animated simulation complete.',
      paused: 'Animation paused.',
      resumed: 'Animation resumed.',
      resetDone: 'State reset.',
      previewHint: 'Enable preview or run animated mode to show a throw.',
      lastThrowHit: 'Last throw: intersection',
      lastThrowMiss: 'Last throw: no intersection',
      xAxisLabel: 'N_done',
      xAxisLogLabel: 'log10(N_done)',
      yAxisPiLabel: 'pi_hat',
      yAxisProbLabel: 'P_hat',
      yAxisPiErrorLabel: '|pi_hat - pi|',
      yAxisProbErrorLabel: '|P_hat - P_theory|',
      yAxisPiCiWidthLabel: '95% CI width for pi_hat',
      yAxisPDiffLabel: 'P_hat - P_theory',
      yAxisLogErrorLabel: 'log10(error)',
      seriesPiLabel: 'pi_hat',
      seriesProbLabel: 'P_hat',
      seriesPiErrorLabel: '|pi_hat - pi|',
      seriesProbErrorLabel: '|P_hat - P_theory|',
      seriesPiCiWidthLabel: '95% CI width for pi_hat',
      seriesPDiffLabel: 'P_hat - P_theory',
      seriesConvLabel: 'log-log error',
      keepNeedlesLabel: 'Show recent needle trail',
      stepModeOff: 'Step mode: OFF',
      stepModeOn: 'Step mode: ON',
      stepIdle: 'Step mode: enable button and click Start.',
      stepThrow: 'Step',
      slopeText: 'Estimated log-log slope: ',
      zReject: 'reject H0 (p<0.05)',
      zKeep: 'do not reject H0 (p>=0.05)'
    }
  };

  function emptySeries() {
    return { probView: true, pi: [], absErr: [], piCiWidth: [], pDiff: [], conv: [] };
  }

  const state = {
    params: { ...defaults },
    running: false,
    paused: false,
    N_done: 0,
    K: 0,
    lastThrow: null,
    rafId: null,
    charts: { piChart: null, errorChart: null, ciWidthChart: null, pDiffChart: null, convChart: null },
    series: emptySeries(),
    chartStep: 50,
    lastChartSample: 0,
    lang: defaults.lang,
    showNeedleTrail: false,
    stepMode: false,
    stepDelayMs: 550,
    lastStepTs: 0,
    needleTrail: []
  };

  const dom = {
    tInput: document.getElementById('tInput'),
    lInput: document.getElementById('lInput'),
    nInput: document.getElementById('nInput'),
    seedInput: document.getElementById('seedInput'),
    langSwitch: document.getElementById('langSwitch'),
    previewToggle: document.getElementById('previewToggle'),
    extendedToggle: document.getElementById('extendedToggle'),
    startBtn: document.getElementById('startBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    resetBtn: document.getElementById('resetBtn'),
    keepNeedlesSwitch: document.getElementById('keepNeedlesSwitch'),
    stepModeBtn: document.getElementById('stepModeBtn'),
    stepExplain: document.getElementById('stepExplain'),
    status: document.getElementById('status'),
    progress: document.getElementById('progress'),
    slopeText: document.getElementById('slopeText'),
    outPTheory: document.getElementById('outPTheory'),
    outK: document.getElementById('outK'),
    outPHat: document.getElementById('outPHat'),
    outPiHat: document.getElementById('outPiHat'),
    outAbsErr: document.getElementById('outAbsErr'),
    outRelErr: document.getElementById('outRelErr'),
    outCILow: document.getElementById('outCILow'),
    outCIHigh: document.getElementById('outCIHigh'),
    outPiCILow: document.getElementById('outPiCILow'),
    outPiCIHigh: document.getElementById('outPiCIHigh'),
    outPiCIWidth: document.getElementById('outPiCIWidth'),
    outZTest: document.getElementById('outZTest'),
    devPHat: document.getElementById('devPHat'),
    devPiAbs: document.getElementById('devPiAbs'),
    devPiRel: document.getElementById('devPiRel'),
    throwCanvas: document.getElementById('throwCanvas'),
    piChartTitle: document.getElementById('piChartTitle'),
    errorChartTitle: document.getElementById('errorChartTitle'),
    piChartNote: document.getElementById('piChartNote'),
    errorChartNote: document.getElementById('errorChartNote')
  };

  const t = (key) => translations[state.lang][key] || key;
  const fmtNum = (v, digits = 6) => (Number.isFinite(v) ? Number(v).toFixed(digits) : '-');
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const experimentControls = [
    dom.tInput,
    dom.lInput,
    dom.nInput,
    dom.seedInput,
    dom.previewToggle,
    dom.extendedToggle,
    dom.keepNeedlesSwitch,
    dom.stepModeBtn
  ];

  function normalCdf(x) {
    const z = Math.abs(x);
    const tv = 1 / (1 + 0.2316419 * z);
    const d = 0.3989423 * Math.exp((-z * z) / 2);
    let p = d * tv * (0.3193815 + tv * (-0.3565638 + tv * (1.781478 + tv * (-1.821256 + tv * 1.330274))));
    p = 1 - p;
    return x < 0 ? 1 - p : p;
  }

  function setStatus(key) {
    dom.status.dataset.i18n = key;
    dom.status.textContent = t(key);
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    document.title = t('pageTitle');
    dom.langSwitch.setAttribute('aria-label', t('langSwitchAria'));
    dom.langSwitch.setAttribute('aria-pressed', String(state.lang === 'en'));
    dom.langSwitch.querySelectorAll('.lang-chip').forEach((chip) => chip.classList.toggle('active', chip.dataset.lang === state.lang));
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const val = t(el.getAttribute('data-i18n'));
      if (val.includes('<code>')) el.innerHTML = val; else el.textContent = val;
    });
    dom.seedInput.placeholder = t('seedPlaceholder');
    syncKeepNeedlesSwitch();
    updateStepModeButton();
    updateStaticChartLanguage();
    refreshOutputs();
    drawVisualization();
    updateCharts();
  }

  function parseAndClampInputs() {
    let changed = false;
    let tVal = Number.parseFloat(dom.tInput.value); if (!Number.isFinite(tVal)) tVal = defaults.t;
    let lVal = Number.parseFloat(dom.lInput.value); if (!Number.isFinite(lVal)) lVal = defaults.l;
    let nVal = Math.trunc(Number.parseFloat(dom.nInput.value)); if (!Number.isFinite(nVal)) nVal = defaults.N;
    const tClamped = clamp(tVal, 0.0001, Number.MAX_SAFE_INTEGER);
    const lClamped = clamp(lVal, 0.0001, Number.MAX_SAFE_INTEGER);
    const nClamped = clamp(nVal, 1, Number(dom.nInput.max));
    if (tVal !== tClamped || lVal !== lClamped || nVal !== nClamped) changed = true;

    let seed = null;
    if (dom.seedInput.value.trim() !== '') {
      const parsed = Math.trunc(Number.parseFloat(dom.seedInput.value));
      if (Number.isFinite(parsed)) seed = parsed | 0; else { seed = defaults.seed; changed = true; }
    }

    dom.tInput.value = String(tClamped);
    dom.lInput.value = String(lClamped);
    dom.nInput.value = String(nClamped);
    dom.seedInput.value = seed === null ? '' : String(seed);
    if (changed) setStatus('clamped');

    return {
      t: tClamped,
      l: lClamped,
      N: nClamped,
      seed,
      showSinglePreview: dom.previewToggle.checked,
      useExtendedFormula: dom.extendedToggle.checked,
      lang: state.lang
    };
  }

  function computeTheoryProbability(tVal, lVal, useExtendedFormula) {
    if (lVal <= tVal) return clamp((2 * lVal) / (Math.PI * tVal), 0, 1);
    if (!useExtendedFormula) return null;
    const r = lVal / tVal;
    return clamp((2 / Math.PI) * (r - Math.sqrt(r * r - 1) + Math.acos(tVal / lVal)), 0, 1);
  }

  function computeMetrics() {
    const { N_done, K } = state;
    const { t: tVal, l: lVal, useExtendedFormula } = state.params;
    const pTheory = computeTheoryProbability(tVal, lVal, useExtendedFormula);
    const pHat = N_done > 0 ? K / N_done : null;
    const piHat = (lVal <= tVal && K > 0 && N_done > 0) ? (2 * lVal * N_done) / (tVal * K) : null;
    const absError = piHat === null ? null : Math.abs(piHat - Math.PI);
    const relError = absError === null ? null : absError / Math.PI;
    const pDiff = (pHat !== null && pTheory !== null) ? (pHat - pTheory) : null;
    const probAbsError = pDiff === null ? null : Math.abs(pDiff);

    let ciLow = null; let ciHigh = null; let ciReady = false;
    if (pHat !== null && N_done >= 30) {
      const margin = 1.96 * Math.sqrt((pHat * (1 - pHat)) / N_done);
      ciLow = clamp(pHat - margin, 0, 1); ciHigh = clamp(pHat + margin, 0, 1); ciReady = true;
    }

    let piCiLow = null; let piCiHigh = null; let piCiWidth = null;
    if (lVal <= tVal && pHat !== null && pHat > 0 && pHat < 1 && N_done >= 30 && piHat !== null) {
      const c = (2 * lVal) / tVal;
      const sePi = (c / (pHat * pHat)) * Math.sqrt((pHat * (1 - pHat)) / N_done);
      const m = 1.96 * sePi;
      if (Number.isFinite(m)) { piCiLow = piHat - m; piCiHigh = piHat + m; piCiWidth = 2 * m; }
    }

    let zScore = null; let pValue = null; let zReject = null;
    if (pTheory !== null && pHat !== null && N_done >= 30 && pTheory > 0 && pTheory < 1) {
      const se0 = Math.sqrt((pTheory * (1 - pTheory)) / N_done);
      if (se0 > 0) { zScore = (pHat - pTheory) / se0; pValue = 2 * (1 - normalCdf(Math.abs(zScore))); zReject = pValue < 0.05; }
    }

    return { pTheory, pHat, piHat, absError, relError, pDiff, probAbsError, ciLow, ciHigh, ciReady, piCiLow, piCiHigh, piCiWidth, zScore, pValue, zReject };
  }

  function estimateSlope(points) {
    if (points.length < 2) return null;
    let sx = 0; let sy = 0; let sxy = 0; let sxx = 0;
    for (let i = 0; i < points.length; i += 1) { sx += points[i].x; sy += points[i].y; sxy += points[i].x * points[i].y; sxx += points[i].x * points[i].x; }
    const n = points.length; const den = n * sxx - sx * sx;
    return den === 0 ? null : (n * sxy - sx * sy) / den;
  }

  function updateChartTitles() {
    const { probView } = state.series;
    dom.piChartTitle.textContent = probView ? t('piChartTitleProb') : t('piChartTitle');
    dom.errorChartTitle.textContent = probView ? t('errorChartTitleProb') : t('errorChartTitle');
    dom.piChartNote.innerHTML = probView ? t('piChartNoteProb') : t('piChartNote');
    dom.errorChartNote.innerHTML = probView ? t('errorChartNoteProb') : t('errorChartNote');
    if (state.charts.piChart) {
      state.charts.piChart.data.datasets[0].label = probView ? t('seriesProbLabel') : t('seriesPiLabel');
      state.charts.errorChart.data.datasets[0].label = probView ? t('seriesProbErrorLabel') : t('seriesPiErrorLabel');
      state.charts.piChart.options.scales.y.title.text = probView ? t('yAxisProbLabel') : t('yAxisPiLabel');
      state.charts.errorChart.options.scales.y.title.text = probView ? t('yAxisProbErrorLabel') : t('yAxisPiErrorLabel');
    }
  }

  function updateStaticChartLanguage() {
    if (!state.charts.piChart) return;
    state.charts.piChart.options.scales.x.title.text = t('xAxisLabel');
    state.charts.errorChart.options.scales.x.title.text = t('xAxisLabel');
    state.charts.ciWidthChart.options.scales.x.title.text = t('xAxisLabel');
    state.charts.pDiffChart.options.scales.x.title.text = t('xAxisLabel');
    state.charts.convChart.options.scales.x.title.text = t('xAxisLogLabel');
    state.charts.ciWidthChart.data.datasets[0].label = t('seriesPiCiWidthLabel');
    state.charts.pDiffChart.data.datasets[0].label = t('seriesPDiffLabel');
    state.charts.convChart.data.datasets[0].label = t('seriesConvLabel');
    state.charts.ciWidthChart.options.scales.y.title.text = t('yAxisPiCiWidthLabel');
    state.charts.pDiffChart.options.scales.y.title.text = t('yAxisPDiffLabel');
    state.charts.convChart.options.scales.y.title.text = t('yAxisLogErrorLabel');
  }

  function pushSeriesPoint(nVal, m) {
    const probView = m.piHat === null;
    if (state.series.probView !== probView) {
      // Earlier probability samples cannot be plotted or fitted as π estimates.
      state.series.probView = probView;
      state.series.pi = [];
      state.series.absErr = [];
      state.series.conv = [];
    }
    const yMain = probView ? m.pHat : m.piHat;
    const yErr = probView ? m.probAbsError : m.absError;
    if (yMain !== null) state.series.pi.push({ x: nVal, y: yMain });
    if (yErr !== null) state.series.absErr.push({ x: nVal, y: yErr });
    if (m.piCiWidth !== null) state.series.piCiWidth.push({ x: nVal, y: m.piCiWidth });
    if (m.pDiff !== null) state.series.pDiff.push({ x: nVal, y: m.pDiff });
    if (yErr !== null && yErr > 0 && nVal > 1) state.series.conv.push({ x: Math.log10(nVal), y: Math.log10(yErr) });
  }

  function updateCharts() {
    if (!state.charts.piChart) return;
    updateChartTitles();
    state.charts.piChart.data.datasets[0].data = state.series.pi;
    state.charts.errorChart.data.datasets[0].data = state.series.absErr;
    state.charts.ciWidthChart.data.datasets[0].data = state.series.piCiWidth;
    state.charts.pDiffChart.data.datasets[0].data = state.series.pDiff;
    state.charts.convChart.data.datasets[0].data = state.series.conv;
    for (const chart of Object.values(state.charts)) {
      if (!observeChartVisibility || visibleCharts.has(chart.canvas)) chart.update('none');
    }
    const slope = estimateSlope(state.series.conv);
    dom.slopeText.textContent = `${t('slopeText')}${slope === null ? '-' : slope.toFixed(3)}`;
  }

  function refreshOutputs() {
    const m = computeMetrics();
    dom.outPTheory.textContent = m.pTheory === null ? '-' : fmtNum(m.pTheory, 6);
    dom.outK.textContent = String(state.K);
    dom.outPHat.textContent = m.pHat === null ? '-' : fmtNum(m.pHat, 6);

    if (state.params.l > state.params.t) {
      dom.outPiHat.textContent = t('piOnlyForShort'); dom.outAbsErr.textContent = '-'; dom.outRelErr.textContent = '-';
    } else if (state.K === 0) {
      dom.outPiHat.textContent = t('notEnoughIntersections'); dom.outAbsErr.textContent = '-'; dom.outRelErr.textContent = '-';
    } else {
      dom.outPiHat.textContent = m.piHat === null ? '-' : fmtNum(m.piHat, 6);
      dom.outAbsErr.textContent = m.absError === null ? '-' : fmtNum(m.absError, 6);
      dom.outRelErr.textContent = m.relError === null ? '-' : fmtNum(m.relError, 6);
    }
    dom.outPiHat.classList.toggle('is-empty', m.piHat === null);

    dom.outCILow.textContent = m.ciLow === null ? '-' : fmtNum(m.ciLow, 6);
    dom.outCIHigh.textContent = m.ciHigh === null ? '-' : fmtNum(m.ciHigh, 6);
    dom.outPiCILow.textContent = m.piCiLow === null ? '-' : fmtNum(m.piCiLow, 6);
    dom.outPiCIHigh.textContent = m.piCiHigh === null ? '-' : fmtNum(m.piCiHigh, 6);
    dom.outPiCIWidth.textContent = m.piCiWidth === null ? '-' : fmtNum(m.piCiWidth, 6);

    if (m.zScore === null || m.pValue === null) dom.outZTest.textContent = '-';
    else dom.outZTest.textContent = `z=${fmtNum(m.zScore, 3)}, p=${fmtNum(m.pValue, 4)}, ${m.zReject ? t('zReject') : t('zKeep')}`;

    dom.devPHat.textContent = m.pDiff === null ? '-' : fmtNum(m.pDiff, 6);
    dom.devPiAbs.textContent = m.absError === null ? '-' : fmtNum(m.absError, 6);
    dom.devPiRel.textContent = m.relError === null ? '-' : fmtNum(m.relError, 6);
    dom.progress.textContent = `${t('progressLabel')}: ${state.N_done} / ${state.params.N}`;
    dom.pauseBtn.textContent = state.paused ? t('resumeBtn') : t('pauseBtn');
  }

  function resizeCanvasForDpr(canvas) {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  function buildNeedleEndpoints(throwData, params, w, h) {
    const spacing = Math.max(38, h / 4.4);
    const scale = spacing / params.t;
    const sign = throwData.sideRand < 0.5 ? -1 : 1;
    const cy = h / 2 + sign * throwData.x * scale;
    const cx = 28 + throwData.cxRand * Math.max(1, w - 56);
    const dx = (params.l / 2) * Math.cos(throwData.theta) * scale;
    const dy = (params.l / 2) * Math.sin(throwData.theta) * scale;
    return { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy };
  }

  function drawVisualization() {
    const canvas = dom.throwCanvas;
    resizeCanvasForDpr(canvas);
    const ctx = canvas.getContext('2d');
    const w = canvas.width; const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const styles = getComputedStyle(document.documentElement);
    const border = styles.getPropertyValue('--border').trim() || '#d9e2f0';
    const text = styles.getPropertyValue('--text').trim() || '#152238';
    const surface = styles.getPropertyValue('--surface-alt').trim() || '#f0f4fa';
    ctx.fillStyle = surface; ctx.fillRect(0, 0, w, h);
    const spacing = Math.max(38, h / 4.4);
    ctx.strokeStyle = border; ctx.lineWidth = 1.2;
    for (let i = -2; i <= 2; i += 1) {
      const y = h / 2 + i * spacing;
      if (y < 0 || y > h) continue;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    let throwData = state.lastThrow;
    if (!throwData && state.params.showSinglePreview && !state.running) {
      const { t, l, seed } = state.params;
      throwData = simulateBatch({ t, l, seed: seed === null ? null : seed + 777 }, 0, 1, 1).needles[0];
    }

    if (!throwData) {
      ctx.fillStyle = text; ctx.font = `${Math.max(14, Math.floor(h * 0.06))}px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif`;
      ctx.fillText(t('previewHint'), 16, 28); return;
    }

    if (state.showNeedleTrail && state.needleTrail.length > 0) {
      ctx.lineWidth = 1.15;
      for (let i = 0; i < state.needleTrail.length; i += 1) {
        const n = state.needleTrail[i]; const ep0 = buildNeedleEndpoints(n, state.params, w, h);
        ctx.strokeStyle = n.intersect ? 'rgba(230,80,80,0.32)' : 'rgba(42,109,244,0.32)';
        ctx.beginPath(); ctx.moveTo(ep0.x1, ep0.y1); ctx.lineTo(ep0.x2, ep0.y2); ctx.stroke();
      }
    }

    const ep = buildNeedleEndpoints(throwData, state.params, w, h);
    ctx.strokeStyle = throwData.intersect ? '#e65050' : '#2a6df4';
    ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ep.x1, ep.y1); ctx.lineTo(ep.x2, ep.y2); ctx.stroke();
    ctx.fillStyle = text; ctx.font = `${Math.max(13, Math.floor(h * 0.05))}px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif`;
    ctx.fillText(throwData.intersect ? t('lastThrowHit') : t('lastThrowMiss'), 16, h - 14);
  }

  function setRunButtons() {
    dom.startBtn.disabled = state.running;
    dom.pauseBtn.disabled = !state.running;
    dom.pauseBtn.textContent = state.paused ? t('resumeBtn') : t('pauseBtn');
    experimentControls.forEach((control) => { control.disabled = state.running; });
  }
  function syncKeepNeedlesSwitch() { dom.keepNeedlesSwitch.checked = state.showNeedleTrail; }
  function updateStepModeButton() {
    dom.stepModeBtn.textContent = state.stepMode ? t('stepModeOn') : t('stepModeOff');
    updateStepExplanation();
  }

  function updateStepExplanation() {
    const { stepMode, running, lastThrow: th } = state;
    let message = '';
    if (stepMode && running && th) {
      message = `${t('stepThrow')} ${state.N_done}: theta=${th.theta.toFixed(3)}, x=${th.x.toFixed(3)}, intersect=${th.intersect}`;
    } else if (stepMode && !running && !th) {
      message = t('stepIdle');
    }
    dom.stepExplain.textContent = message;
  }

  function sampleChartsIfNeeded(force = false) {
    const sampleDue = state.N_done - state.lastChartSample >= state.chartStep;
    if ((force || sampleDue || state.N_done === state.params.N) && state.lastChartSample !== state.N_done) {
      pushSeriesPoint(state.N_done, computeMetrics());
      state.lastChartSample = state.N_done;
      updateCharts();
    }
  }

  function configureChartDensity() {
    const n = state.params.N;
    if (n <= 1000) state.chartStep = 1;
    else if (n <= 10000) state.chartStep = 5;
    else if (n <= 100000) state.chartStep = 20;
    else state.chartStep = 50;
  }

  let worker = null;
  function stopWorker() {
    worker?.terminate();
    worker = null;
  }

  function stopSimulation() {
    stopWorker();
    if (state.rafId !== null) { cancelAnimationFrame(state.rafId); state.rafId = null; }
    state.running = false; state.paused = false; setRunButtons();
  }

  function runAnimated() {
    state.running = true; state.paused = false; state.lastStepTs = 0;
    setRunButtons(); setStatus('runAnimated'); updateStepExplanation();
    function finishBatch({ count, hits, needles }) {
      state.N_done += count;
      state.K += hits;
      state.lastThrow = needles[needles.length - 1];
      if (state.showNeedleTrail) {
        const first = state.N_done - needles.length;
        for (let i = 0; i < needles.length; i++) {
          state.needleTrail[(first + i) % maxVisualNeedles] = needles[i];
        }
      }
      if (state.stepMode) updateStepExplanation();
      sampleChartsIfNeeded(false); refreshOutputs(); drawVisualization(); state.rafId = requestAnimationFrame(tick);
    }

    // At most one batch is in flight. A pause or reset discards its reply.
    if (state.params.N > 1_000_000 && !state.stepMode && location.protocol !== 'file:' && typeof Worker === 'function') {
      try {
        const active = new Worker('engine/simulation.js');
        worker = active;
        active.onmessage = ({ data }) => {
          if (worker === active) finishBatch(data);
        };
        active.onerror = event => {
          if (worker !== active) return;
          event.preventDefault();
          stopWorker();
          if (state.rafId === null) state.rafId = requestAnimationFrame(tick);
        };
        active.postMessage(state.params.seed === null ? null : moduleCode);
      } catch {
        // A sandboxed page can forbid workers. Use smaller batches below.
        stopWorker();
      }
    }

    const tick = (ts) => {
      state.rafId = null;
      if (!state.running || state.paused) return;
      const remaining = state.params.N - state.N_done;
      if (remaining <= 0) {
        sampleChartsIfNeeded(true); refreshOutputs(); stopSimulation(); drawVisualization();
        setStatus('doneAnimated'); updateStepExplanation(); return;
      }

      let chunk = Math.max(130, Math.ceil(state.params.N / targetAnimationFrames));
      if (state.params.N <= 300) chunk = 1; else if (state.params.N <= 2000) chunk = 5;
      if (state.stepMode) {
        if (state.lastStepTs && ts - state.lastStepTs < state.stepDelayMs) { state.rafId = requestAnimationFrame(tick); return; }
        state.lastStepTs = ts; chunk = 1;
      }

      const count = Math.min(remaining, chunk, worker ? Infinity : 50_000);
      const keep = state.showNeedleTrail ? maxVisualNeedles : 1;
      if (worker) {
        worker.postMessage({ params: state.params, start: state.N_done, count, keep });
      } else {
        finishBatch({ count, ...simulateBatch(state.params, state.N_done, count, keep) });
      }
    };
    state.rafId = requestAnimationFrame(tick);
  }

  function resetForNewRun() {
    stopSimulation();
    state.N_done = 0; state.K = 0; state.lastThrow = null; state.lastStepTs = 0; state.needleTrail = []; state.lastChartSample = 0;
    state.series = emptySeries();
    updateCharts(); refreshOutputs(); updateStepExplanation();
  }

  function makeLineChart(canvasId, color, labelKey, yAxisKey) {
    return new Chart(document.getElementById(canvasId), {
      type: 'line',
      platform: IntegerSizePlatform,
      data: { datasets: [{ label: t(labelKey), data: [], borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: (ctx) => (state.params.N <= 1000 ? 2 : 0), pointHoverRadius: 4 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, parsing: false,
        onResize: (chart) => chart.platform.restoreBitmapSize(chart),
        scales: {
          x: { type: 'linear', title: { display: true, text: t('xAxisLabel') } },
          y: { type: 'linear', title: { display: true, text: t(yAxisKey) } }
        },
        plugins: { legend: { display: false } }
      }
    });
  }

  function initCharts() {
    state.charts.piChart = makeLineChart('piChart', '#2a6df4', 'seriesPiLabel', 'yAxisPiLabel');
    state.charts.errorChart = makeLineChart('errorChart', '#e65050', 'seriesPiErrorLabel', 'yAxisPiErrorLabel');
    state.charts.ciWidthChart = makeLineChart('ciWidthChart', '#0f9d58', 'seriesPiCiWidthLabel', 'yAxisPiCiWidthLabel');
    state.charts.pDiffChart = makeLineChart('pDiffChart', '#945500', 'seriesPDiffLabel', 'yAxisPDiffLabel');
    state.charts.convChart = new Chart(document.getElementById('convChart'), {
      type: 'line',
      platform: IntegerSizePlatform,
      data: { datasets: [{ label: t('seriesConvLabel'), data: [], borderColor: '#6c5ce7', backgroundColor: '#6c5ce7', borderWidth: 2, pointRadius: (ctx) => (state.params.N <= 1000 ? 2 : 0), pointHoverRadius: 4 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, parsing: false,
        onResize: (chart) => chart.platform.restoreBitmapSize(chart),
        scales: { x: { type: 'linear', title: { display: true, text: t('xAxisLogLabel') } }, y: { type: 'linear', title: { display: true, text: t('yAxisLogErrorLabel') } } },
        plugins: { legend: { display: false } }
      }
    });
    if (observeChartVisibility) {
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visibleCharts.add(entry.target);
            const chart = Object.values(state.charts).find(chart => chart.canvas === entry.target);
            chart?.update('none');
          } else visibleCharts.delete(entry.target);
        }
      });
      for (const chart of Object.values(state.charts)) observer.observe(chart.canvas);
    }
    // Printing must include current data for charts outside the viewport too.
    window.addEventListener('beforeprint', () => {
      for (const chart of Object.values(state.charts)) chart.update('none');
    });
  }

  function prefillFromQuery() {
    const q = new URLSearchParams(window.location.search);
    if (q.has('t')) dom.tInput.value = q.get('t');
    if (q.has('l')) dom.lInput.value = q.get('l');
    if (q.has('N')) dom.nInput.value = q.get('N');
    if (q.has('seed')) dom.seedInput.value = q.get('seed');
  }

  function onStart() { resetForNewRun(); state.params = parseAndClampInputs(); configureChartDensity(); setRunButtons(); refreshOutputs(); drawVisualization(); runAnimated(); }
  function onPauseResume() {
    if (!state.running) return;
    state.paused = !state.paused; setRunButtons();
    if (state.paused) { stopWorker(); if (state.rafId !== null) cancelAnimationFrame(state.rafId); state.rafId = null; setStatus('paused'); }
    else { setStatus('resumed'); runAnimated(); }
  }
  function onReset() { setStatus('resetDone'); state.params = parseAndClampInputs(); configureChartDensity(); resetForNewRun(); drawVisualization(); }
  function onExperimentConfigChange() {
    setStatus('resetDone');
    state.params = parseAndClampInputs();
    configureChartDensity();
    resetForNewRun();
    drawVisualization();
  }
  function onToggleNeedleTrail() {
    state.showNeedleTrail = dom.keepNeedlesSwitch.checked;
    drawVisualization();
  }
  function onTogglePreview() { state.params.showSinglePreview = dom.previewToggle.checked; drawVisualization(); }
  function onToggleStepMode() { state.stepMode = !state.stepMode; updateStepModeButton(); }

  function bindEvents() {
    dom.startBtn.addEventListener('click', onStart);
    dom.pauseBtn.addEventListener('click', onPauseResume);
    dom.resetBtn.addEventListener('click', onReset);
    dom.keepNeedlesSwitch.addEventListener('change', onToggleNeedleTrail);
    dom.previewToggle.addEventListener('change', onTogglePreview);
    dom.stepModeBtn.addEventListener('click', onToggleStepMode);
    dom.langSwitch.addEventListener('click', () => {
      state.lang = state.lang === 'cs' ? 'en' : 'cs';
      try { localStorage.setItem('lang', state.lang); } catch {
        // Keep the selected language for this page when storage is disabled.
      }
      applyLanguage();
    });
    [dom.tInput, dom.lInput, dom.nInput, dom.seedInput, dom.extendedToggle].forEach((el) => {
      el.addEventListener('change', onExperimentConfigChange);
    });
    window.addEventListener('resize', drawVisualization);
  }

  function initLanguage() {
    try { state.lang = localStorage.getItem('lang') === 'en' ? 'en' : 'cs'; } catch {
      state.lang = defaults.lang;
    }
    applyLanguage();
  }

  function init() {
    prefillFromQuery();
    state.params = parseAndClampInputs();
    configureChartDensity();
    initCharts();
    initLanguage();
    bindEvents();
    setRunButtons();
    refreshOutputs();
    drawVisualization();
    updateStepModeButton();
    setStatus('ready');
  }

  init();
})();
