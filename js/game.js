/* ===== 多音字大冒险 · 游戏逻辑（玩法：给语境词，选正确读音） ===== */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };

  var STATE = {
    grade: "all",
    roundSize: 10,
    sound: true,
    speech: true,
    questions: [],
    index: 0,
    score: 0,
    correct: 0,
    combo: 0,
    maxCombo: 0,
    best: 0
  };

  var CUSTOM_KEY = "duoyinzi_custom_v1";
  var BEST_KEY = "duoyinzi_best_v1";

  /* ==================== 数据 ==================== */
  function getCustom() {
    try {
      var raw = localStorage.getItem(CUSTOM_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function setCustom(arr) {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(arr));
  }

  function getAllData() {
    var custom = getCustom().filter(function (d) { return d && d.字; });
    return DUOYINZI_DATA.concat(custom);
  }

  function countByGrade(grade) {
    return getAllData().filter(function (d) { return d.年级 == grade; }).length;
  }

  /* ==================== 音效（Web Audio 合成） ==================== */
  var AudioCtx = window.AudioContext || window.webkitAudioContext;
  var ctx = null;

  function ensureCtx() {
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function beep(freq, dur, type, vol) {
    if (!STATE.sound) return;
    var c = ensureCtx();
    if (!c) return;
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = type || "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.25, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + (dur || 0.2));
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + (dur || 0.2));
  }

  function soundCorrect() {
    beep(523, 0.12, "triangle", 0.3);
    setTimeout(function () { beep(784, 0.15, "triangle", 0.3); }, 120);
    setTimeout(function () { beep(1046, 0.25, "triangle", 0.3); }, 260);
  }

  function soundWrong() {
    beep(220, 0.25, "sawtooth", 0.18);
    setTimeout(function () { beep(165, 0.3, "sawtooth", 0.18); }, 250);
  }

  function soundCombo() {
    beep(1318, 0.1, "square", 0.15);
    setTimeout(function () { beep(1760, 0.15, "square", 0.15); }, 90);
  }

  function soundWin() {
    [523, 659, 784, 1046].forEach(function (f, i) {
      setTimeout(function () { beep(f, 0.25, "triangle", 0.3); }, i * 180);
    });
  }

  /* ==================== 语音朗读（读语境词） ==================== */
  function speak(text) {
    if (!STATE.speech) return;
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = 0.85;
    window.speechSynthesis.speak(u);
  }

  /* ==================== 出题 ==================== */
  function buildQuestions() {
    // 只选至少有 2 个读音的字（否则没有可选项）
    var pool = getAllData().filter(function (d) {
      return (STATE.grade === "all" || d.年级 == STATE.grade) &&
             d.读音 && d.读音.length >= 2;
    });
    if (pool.length === 0) {
      alert("这个词库还没有可出题的字。每个字至少要有两个读音（可在“加字”里补充）。");
      return false;
    }

    var qs = [];
    var size = Math.min(STATE.roundSize, pool.length * 2);
    var guard = 0;

    while (qs.length < size && guard < 800) {
      guard++;
      var c = pool[Math.floor(Math.random() * pool.length)];
      if (!c.读音 || c.读音.length < 2) continue;

      // 随机选一个读音作为“正确读音”
      var target = c.读音[Math.floor(Math.random() * c.读音.length)];
      if (!target.例) continue;

      // 选项＝这个字的全部读音，乱序
      var options = c.读音.map(function (r) { return { 拼: r.拼, 例: r.例, 义: r.义 }; });
      shuffle(options);

      qs.push({
      字: c.字,
      语境: target.例,
      答案: target.拼,
      选项: options
    });
    }

    if (qs.length === 0) {
      alert("词库存量不足，请先在“加字”里补充至少 1 个字（含两个读音）。");
      return false;
    }

    // 打乱题目顺序
    for (var i = qs.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = qs[i]; qs[i] = qs[j]; qs[j] = t;
    }
    STATE.questions = qs;
    return true;
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ==================== 界面切换 ==================== */
  var screens = ["home", "manage", "game", "end"];
  function showScreen(name) {
    screens.forEach(function (s) {
      var el = $("screen-" + s);
      if (el) el.classList.toggle("active", s === name);
    });
  }

  /* ==================== 渲染题目 ==================== */
  function renderQuestion() {
    clearAutoTimer();
    var q = STATE.questions[STATE.index];
    $("g-progress").textContent = (STATE.index + 1) + " / " + STATE.questions.length;
    $("g-bar").style.width = ((STATE.index) / STATE.questions.length * 100) + "%";
    $("g-score").textContent = STATE.score;
    $("g-char").textContent = q.字;
    $("g-context").textContent = q.语境;
    $("g-combo").textContent = STATE.combo >= 2 ? "🔥 x" + STATE.combo : "";
    $("g-combo").classList.toggle("show", STATE.combo >= 2);

    $("explain-box").classList.remove("show");

    var card = $("card");
    card.classList.remove("shake", "correct-joy");
    card.style.animation = "none";
    void card.offsetWidth;
    card.style.animation = "pop .35s";

    // 生成读音选项按钮
    var box = $("g-options");
    box.innerHTML = "";
    q.选项.forEach(function (opt) {
      var btn = document.createElement("button");
      btn.className = "option-btn";
      btn.textContent = opt.拼;
      btn.dataset.pin = opt.拼;
      btn.addEventListener("click", function () {
        handleAnswer(btn, opt);
      });
      box.appendChild(btn);
    });

    if (STATE.speech) speak(q.语境);
  }

  /* ==================== 判断 ==================== */
  function handleAnswer(btn, opt) {
    var q = STATE.questions[STATE.index];
    var isRight = opt.拼 === q.答案;

    var allBtns = $("g-options").querySelectorAll(".option-btn");
    for (var i = 0; i < allBtns.length; i++) {
      allBtns[i].disabled = true;
      if (allBtns[i].dataset.pin === q.答案) allBtns[i].classList.add("correct");
      if (allBtns[i] === btn) btn.classList.add(isRight ? "correct" : "wrong");
    }

    var card = $("card");
    if (isRight) {
      STATE.correct++;
      STATE.combo++;
      if (STATE.combo > STATE.maxCombo) STATE.maxCombo = STATE.combo;
      STATE.score += 10 + Math.min(STATE.combo, 10);
      soundCorrect();
      card.classList.add("correct-joy");
      if (STATE.combo >= 3 && STATE.combo % 3 === 0) soundCombo();
    } else {
      STATE.combo = 0;
      soundWrong();
      card.classList.add("shake");
    }

    $("g-score").textContent = STATE.score;
    $("g-combo").textContent = STATE.combo >= 2 ? "🔥 x" + STATE.combo : "";
    $("g-combo").classList.toggle("show", STATE.combo >= 2);

    // 解释
    var target = null;
    q.选项.forEach(function (o) { if (o.拼 === q.答案) target = o; });
    var others = q.选项.filter(function (o) { return o.拼 !== q.答案; });
    var othersTxt = others.map(function (o) {
      return "“" + o.拼 + (o.义 ? "（" + o.义 + "）" : "") +
        (o.例 ? "，如“" + o.例 + "”" : "") + "”";
    }).join("、");

    var html;
    if (isRight) {
      html = "✅ 答对啦！<br>" +
        "“" + q.字 + "”在“" + q.语境 + "”中读 <b>" + q.答案 + "</b>" +
        (target.义 ? "（" + target.义 + "）" : "") + "。<br>" +
        (others.length ? "这个字还有别的读音：" + othersTxt + "。" : "");
    } else {
      html = "❌ 再想想～<br>" +
        "“" + q.字 + "”在“" + q.语境 + "”中应读 <b>" + q.答案 + "</b>" +
        (target.义 ? "（" + target.义 + "）" : "") + "。<br>" +
        (others.length ? "这个字还有别的读音：" + othersTxt + "。" : "");
    }
    $("explain-text").innerHTML = html;
    $("explain-box").classList.add("show");
    $("auto-hint").style.display = _autoSwitch ? "" : "none";

    // 自动切换下一题：答对快（1.4s）、答错慢（2.6s，留足看解释）
    scheduleNext(isRight ? 1400 : 2600);
  }

  /* ==================== 自动切换 ==================== */
  var _autoTimer = null;
  var _autoSwitch = true;

  function clearAutoTimer() {
    if (_autoTimer) { clearTimeout(_autoTimer); _autoTimer = null; }
  }

  function scheduleNext(delay) {
    clearAutoTimer();
    if (!_autoSwitch) return;
    _autoTimer = setTimeout(function () { goNext(); }, delay);
  }

  function goNext() {
    clearAutoTimer();
    STATE.index++;
    if (STATE.index >= STATE.questions.length) {
      finishGame();
    } else {
      renderQuestion();
    }
  }

  /* ==================== 结算 ==================== */
  function finishGame() {
    var total = STATE.questions.length;
    var pct = Math.round(STATE.correct / total * 100);
    var stars = pct === 100 ? 3 : (pct >= 80 ? 2 : (pct >= 60 ? 1 : 0));

    $("end-score").textContent = STATE.score;
    $("end-correct").textContent = pct + "%";
    $("end-combo").textContent = STATE.maxCombo;

    var starEls = "";
    for (var i = 0; i < 3; i++) {
      starEls += '<span class="star' + (i < stars ? " show" : "") + '" style="animation-delay:' + (i * 0.25) + 's">' + (i < stars ? "⭐" : "☆") + "</span>";
    }
    $("end-stars").innerHTML = starEls;

    var best = STATE.best;
    if (STATE.score > best) {
      best = STATE.score;
      localStorage.setItem(BEST_KEY, String(best));
    }
    $("end-best").textContent = best;

    $("end-title").textContent =
      pct === 100 ? "太棒了！全对！🎉" :
      (pct >= 80 ? "真厉害！👏" :
      (pct >= 60 ? "不错哦，继续加油！💪" : "再练一练就更好啦！🌟"));

    if (STATE.sound && pct === 100) soundWin();
    showScreen("end");
  }

  function startGame() {
    if (!buildQuestions()) return;
    STATE.index = 0;
    STATE.score = 0;
    STATE.correct = 0;
    STATE.combo = 0;
    STATE.maxCombo = 0;
    STATE.best = parseInt(localStorage.getItem(BEST_KEY) || "0", 10);
    $("best-score").textContent = STATE.best;
    $("g-grade").textContent = gradeName(STATE.grade);
    showScreen("game");
    renderQuestion();
  }

  /* ==================== 管理词库 ==================== */
  function renderCustom() {
    var custom = getCustom();
    $("custom-count").textContent = custom.length;
    var ul = $("custom-list");
    ul.innerHTML = "";
    if (custom.length === 0) {
      ul.innerHTML = '<li style="color:#b8946b">还没有自定义的字。</li>';
      return;
    }
    custom.forEach(function (d, idx) {
      var li = document.createElement("li");
      li.innerHTML =
        "<span><b>" + d.字 + "</b> " +
        d.读音.map(function (r) { return r.拼 + "(" + (r.例 || "") + ")"; }).join(" ｜ ") +
        '<span class="grade-tag">' + gradeTag(d.年级) + "</span></span>" +
        '<button class="del" data-idx="' + idx + '">✕</button>';
      ul.appendChild(li);
    });
    var dels = ul.querySelectorAll(".del");
    for (var i = 0; i < dels.length; i++) {
      dels[i].addEventListener("click", function () {
        var arr = getCustom();
        arr.splice(parseInt(this.dataset.idx, 10), 1);
        setCustom(arr);
        renderCustom();
        updateCounts();
        if (STATE.sound) beep(600, 0.1, "sine", 0.15);
      });
    }
  }

  function addChar() {
    var ch = $("inp-char").value.trim();
    var pin = $("inp-pinyin").value.trim();
    var mean = $("inp-mean").value.trim();
    var ex = $("inp-example").value.trim();
    var grade = $("inp-grade").value;

    if (!ch) { alert("请输入汉字！"); return; }
    if (!pin) { alert("请输入拼音！"); return; }
    if (!ex) { alert("请输入一个例词，例如“行走”"); return; }

    var arr = getCustom();
    var existing = null;
    arr.forEach(function (d) { if (d.字 === ch) existing = d; });

    if (existing) {
      var dup = false;
      existing.读音.forEach(function (x) { if (x.拼 === pin) dup = true; });
      if (dup) {
        alert("这个字的这个读音已存在，不用重复添加。");
      } else {
        existing.读音.push({ 拼: pin, 义: mean || pin, 例: ex });
        setCustom(arr);
        if (STATE.sound) beep(880, 0.12, "sine", 0.2);
        alert("已添加读音 “" + pin + "”。现在共有 " + existing.读音.length + " 个读音，可以出题了！");
      }
    } else {
      arr.push({
        "字": ch,
        "读音": [{ "拼": pin, "义": mean || pin, "例": ex }],
        "年级": parseInt(grade, 10)
      });
      setCustom(arr);
      if (STATE.sound) beep(880, 0.12, "sine", 0.2);
      alert("已添加！“" + ch + "”现在只有 1 个读音。\n再为它添加第二个读音（另一个读音的拼音和语境词），它才能出现在游戏里。");
    }

    renderCustom();
    updateCounts();
    $("inp-char").value = ""; $("inp-pinyin").value = "";
    $("inp-mean").value = ""; $("inp-example").value = "";
  }

  function exportCustom() {
    var custom = getCustom();
    var blob = new Blob([JSON.stringify(custom, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "duoyinzi-custom.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importCustom(file) {
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var arr = JSON.parse(e.target.result);
        if (!Array.isArray(arr)) throw new Error("格式错误");
        var ok = arr.filter(function (d) { return d && d.字; });
        setCustom(ok);
        renderCustom();
        updateCounts();
        if (STATE.sound) soundCorrect();
        alert("成功导入 " + ok.length + " 个字！");
      } catch (err) {
        alert("导入失败：文件格式不正确。");
      }
    };
    reader.readAsText(file);
  }

  function updateCounts() {
    $("count-1").textContent = countByGrade(1) + " 个字";
    $("count-2").textContent = countByGrade(2) + " 个字";
    $("count-3").textContent = countByGrade(3) + " 个字";
    $("count-4").textContent = countByGrade(4) + " 个字";
    $("count-all").textContent = getAllData().length + " 个字";
  }

  function gradeName(g) {
    return g === "1" ? "一年级" :
           g === "2" ? "二年级" :
           g === "3" ? "三年级" :
           g === "4" ? "四年级" : "混合挑战";
  }

  function gradeTag(g) {
    return g == 1 ? "一年级" : g == 2 ? "二年级" : g == 3 ? "三年级" : "四年级";
  }

  /* ==================== 初始化事件 ==================== */
  function init() {
    // 词库选择
    var gradeBtns = document.querySelectorAll(".grade-btn");
    for (var i = 0; i < gradeBtns.length; i++) {
      gradeBtns[i].addEventListener("click", function () {
        gradeBtns.forEach(function (b) { b.classList.remove("selected"); });
        this.classList.add("selected");
        STATE.grade = this.dataset.grade;
      });
    }
    // 默认选中一年级
    var defBtn = document.querySelector('.grade-btn[data-grade="1"]');
    if (defBtn) {
      defBtn.classList.add("selected");
      STATE.grade = defBtn.dataset.grade;
    }

    // 轮数
    var roundBtns = document.querySelectorAll(".round-btn");
    for (var j = 0; j < roundBtns.length; j++) {
      roundBtns[j].addEventListener("click", function () {
        roundBtns.forEach(function (b) { b.classList.remove("active"); });
        this.classList.add("active");
        STATE.roundSize = parseInt(this.dataset.n, 10);
      });
    }

    // 开关
    $("toggle-sound").addEventListener("change", function () {
      STATE.sound = this.checked;
      if (this.checked) beep(700, 0.1, "sine", 0.2);
    });
    $("toggle-speech").addEventListener("change", function () {
      STATE.speech = this.checked;
    });
    $("toggle-auto").addEventListener("change", function () {
      _autoSwitch = this.checked;
      clearAutoTimer();
    });

    // 开始
    $("btn-start").addEventListener("click", startGame);

    // 下一题（也可作为自动切换的“跳过”按钮）
    $("btn-next").addEventListener("click", goNext);

    // 结算按钮
    $("btn-again").addEventListener("click", startGame);
    $("btn-home").addEventListener("click", function () {
      showScreen("home");
      updateCounts();
    });

    // 管理
    $("btn-manage").addEventListener("click", function () {
      renderCustom();
      showScreen("manage");
    });
    $("btn-back").addEventListener("click", function () {
      showScreen("home");
      updateCounts();
    });
    $("btn-add-char").addEventListener("click", addChar);
    $("btn-export").addEventListener("click", exportCustom);
    $("btn-import").addEventListener("click", function () {
      $("file-import").click();
    });
    $("file-import").addEventListener("change", function () {
      if (this.files && this.files[0]) importCustom(this.files[0]);
      this.value = "";
    });
    $("btn-clear-custom").addEventListener("click", function () {
      if (confirm("确定要清空所有自定义的字吗？")) {
        setCustom([]);
        renderCustom();
        updateCounts();
      }
    });

    updateCounts();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();