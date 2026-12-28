// Append text to the DOM
function append_text(txt) {
    let docbody = resultTarget();
    // docbody.appendChild(document.createTextNode(txt));
    /*meow meow 20230307*/
    let newP = document.createElement("p");
    // newP.setAttribute("text-align", "center");
    newP.style.margin = "0 auto";
    // newP.setAttribute("color", "white");
    newP.style.color = "#FFFFFF";
    let myTextNode = document.createTextNode(txt);
    newP.appendChild(myTextNode);
    docbody.appendChild(newP);
    
    docbody.appendChild(document.createElement("br"));
  }
  
  // Append row data to a row
  function append_td(row, txt) {
    let tdata = document.createElement("td");
    tdata.appendChild(document.createTextNode(txt));
    row.appendChild(tdata);
  }
  
  // Append a row of data to a table
  function append_tr(table) {
    let trow = document.createElement("tr");
    for (let i = 1; i < arguments.length; ++i) {
      append_td(trow, arguments[i]);
    }
    table.appendChild(trow);
  }
  
  // Append a table to the DOM and return a reference to it
  // Arguments are table headings (variable length)
  function make_table() {
    let docbody, table, thead, tbody, trow, i;
  
    docbody = technicalTableTarget || resultTarget();
    table = document.createElement("table");
    table.setAttribute("border", "3");
    
    /*meow meow 20230307*/
    // table.setAttribute("align", "center");
    table.style.margin = "auto";
    table.setAttribute("bgcolor", "#B0C4DE");

    thead = document.createElement("thead");
    table.appendChild(thead);
    tbody = document.createElement("tbody");
    table.appendChild(tbody);
    docbody.appendChild(table);
  
    trow = document.createElement("tr");
    for (i = 0; i < arguments.length; ++i) {
      append_td(trow, arguments[i]);
    }
    thead.appendChild(trow);
  
    return tbody;
  }
  
  longform = true;	// All questions or first 370
  gender = 0;		// 0==male, 1==female
  ans = []; 		// Answers to questions: [T,F,?]
  var resultContainer = null;
  var profileCharts = [];
  var technicalTableTarget = null;
  var lastScoreDetails = null;
  function resultTarget() { return resultContainer || document.body; }
  function resetResults() {
    profileCharts.forEach(function (chart) { chart.destroy(); });
    profileCharts = [];
    technicalTableTarget = null;
    if (resultContainer) resultContainer.parentNode.removeChild(resultContainer);
    resultContainer = document.createElement('section');
    resultContainer.setAttribute('id', 'score-results');
    document.body.appendChild(resultContainer);
  }

  // 只有全部题对都在当前卷内且完成作答，才展示完整的VRIN/TRIN分数。
  function rinComplete(scale, limit) {
    return scale[1].every(function (pair) {
      return pair[0] <= limit && pair[2] <= limit &&
        (ans[pair[0]] === 'T' || ans[pair[0]] === 'F') &&
        (ans[pair[2]] === 'T' || ans[pair[2]] === 'F');
    });
  }

  
  /* meowmeow 20230307 */
  // var ans_debug = ["FTTTTFFFFFTTFTTTTTFFFFTFTTFTTFTTTTTTFFFTTTTFTFFFTFFTTFTTTFTTTTFTTTTFFFFFFFTTTFFFFFFTFFTTTFTFFTTFFFTTTFFFFFTFFTFFFTTTFFFFFFTFTFFTFFTFFTTTFTTFFTFTTFTFFFFTTTFFTTFFFFTFTTTFTTTFTTFFTTTTFFTFFFTFTTTFTFTTTTFFFFFFTTFFTTFTFFFTTFTTFFTFTTTFTTFFFTFTFTTFTFTFTTFFFFFFTFFTTFTTFTFFTTFFFTFTFFTFTFTTTTTTFTFFTFTFFTFFFFFFFTFFFFFFFTTTFTFFFFFTFTFTTTTFFFFTTTTTFFTFFFTTTFFTTTFTFFTFFTTFFTFFFTTTTFTFTTTFTFFTFFTFTFFTTTFTFTFTTTFFTTTFTFFFTTTFTFTFTFTTFTTFFTTTFFTFTFFTTTTTFTTFFFTTFFFTFFTTFTFTFTTTFFTTTFTTFTFFFTTFTFTTFTTFTTFFTTFTFFFTTTFTFTFFTFTFTTTFFFFFTTFFTTTFTTTFTFFTTFFFTFTTFTTTFFFFFFTTFFFFTFFFTTF"]
  

  // Score the test
  function score() {
    resetResults();
    if (!longform) ans = ans.slice(0, short_form_question_count() + 1);
    var answerLimit = longform ? questions.length - 1 : short_form_question_count();
    // Change mouse pointer to wait indicator
    // This does not seem to work because JavaScript blocks the UI message pump :(
    document.body.style.cursor = "wait";
  
    // Variable declarations
    let i, j, tscale, q, n, s, rp;
    let k, rawscore, kscore, tscore, percent;
    let t_cnt, f_cnt, cs_cnt, pe;
  
    // Keep the detailed tables together until the basic result has been rendered.
    let technicalTables = document.createElement('section');
    technicalTableTarget = technicalTables;
    // Make the scale and critical item tables
    let scale_table = make_table("Scale", "Scale Description", "Raw Score", "K Score", "T Score (美国常模)", "% Answered");
    let ci_table = make_table("Scale", "Scale Description", "Question", "Answer", "Question Text");
    technicalTableTarget = null;
    let technicalScaleRows = [];
    let criticalItemRows = [];

    let tscoreArray = [];
  
    // Count the number of True, False, and Can't Say answers
    n = longform ? questions.length : 371;
    t_cnt = 0;
    f_cnt = 0;
    cs_cnt = 0;
    for (q = 1; q < n; ++q) {
      switch (ans[q]) {
        case "T":
          ++t_cnt;
          break;
        case "F":
          ++f_cnt;
          break;
        default:
          ++cs_cnt;
          break;
      }
    }
    --q;
  
    // Add T/F/? stats to scale table
    append_tr(scale_table, "True", " ", t_cnt, " ", " ", (t_cnt * 100 / q).toPrecision(3));
    append_tr(scale_table, "False", " ", f_cnt, " ", " ", (f_cnt * 100 / q).toPrecision(3));
    append_tr(scale_table, "?", " ", cs_cnt, " ", " ", (cs_cnt * 100 / q).toPrecision(3));
  
    // Score the TRIN/VRIN scales
    // Iterate the *RIN scales
    for (i = 0; i < rin.length; ++i) {
      // Start with default score
      rawscore = rin[i][0][2];
      // Iterate all the answer pairs
      for (j = 0; j < rin[i][1].length; ++j) {
        // Get reference to answer pair
        rp = rin[i][1][j];
        // If answers match, update the raw score
        if (ans[rp[0]] === rp[1] && ans[rp[2]] === rp[3]) {
          rawscore += rp[4];
        }
      }
      // Append results to scale table
      // append_tr(scale_table, rin[i][0][0], rin[i][0][1], rawscore, " ", rin[i][2 + gender][rawscore], " ");
      // 20240823 同样的，值为undefined的时候，显示别的东西。注意TRIN与VRIN与其他的表项是分开处理的。话说这两项是什么意思来着？
      var complete = rinComplete(rin[i], answerLimit);
      var rinT = complete ? rin[i][2 + gender][rawscore] : undefined;
      append_tr(scale_table, rin[i][0][0], rin[i][0][1],
        complete ? rawscore : '未完整作答', " ",
        complete ? (rinT === undefined ? "过高或过低" : rinT) : '不可计算', " ");
      technicalScaleRows.push({
        scale: rin[i][0][0], name: rin[i][0][1],
        rawScore: complete ? rawscore : null, kScore: null,
        usTScore: rinT === undefined ? null : rinT, percentAnswered: null,
        note: !complete ? 'incomplete' : (rinT === undefined ? 'out-of-range' : null)
      });
    }
  
    // Score the scales and critical items
    k = 0;
    pe = 0;
    // Iterate all the scales
    for (i = 0; i < scales.length; ++i) {
      n = 0;
      rawscore = 0;
      // Get the T score table, critcal items will not have this (undefined)
      tscale = scales[i][3 + gender];
      // 短卷不能给依赖后197题的量表产生部分原始分/T分。
      if (!longform && scales[i][1].concat(scales[i][2]).some(function (item) { return item > 370; })) {
        tscoreArray[i] = undefined;
        if (tscale !== undefined && tscale.length) {
          append_tr(scale_table, scales[i][0][1], scales[i][0][2], '短卷不适用', ' ', '不可计算', ' ');
          technicalScaleRows.push({
            scale: scales[i][0][1], name: scales[i][0][2],
            rawScore: null, kScore: null, usTScore: null, percentAnswered: null, note: 'full-form-only'
          });
        }
        continue;
      }
      // Mf的另一性别条目没有T表，不能误报成受测者分数过高/过低。
      if (tscale !== undefined && !tscale.length) {
        tscoreArray[i] = undefined;
        continue;
      }
      // Iterate the True question list
      for (j = 0; j < scales[i][1].length; ++j) {
        // Get the question number
        q = scales[i][1][j];
        // Act upon the answer to that question
        switch (ans[q]) {
          // True
          case "T":
            // Increment the answer count
            ++n;
            // Increment raw score only if True
            ++rawscore;
            // If this is a critcal item, add it to the critical items table
            if (tscale === undefined) {
              append_tr(ci_table, scales[i][0][1], scales[i][0][2], q, "True", questions[q]);
              criticalItemRows.push({
                scale: scales[i][0][1], name: scales[i][0][2], question: q, answer: 'True', questionText: questions[q]
              });
            }
            break;
          case "F":
            // Increment the answer count
            ++n;
            break;
        }
      }
      // Iterate the False question list (same procedure as True above)
      for (j = 0; j < scales[i][2].length; ++j) {
        q = scales[i][2][j];
        switch (ans[q]) {
          case "F":
            ++n;
            ++rawscore;
            if (tscale === undefined) {
              append_tr(ci_table, scales[i][0][1], scales[i][0][2], q, "False", questions[q]);
              criticalItemRows.push({
                scale: scales[i][0][1], name: scales[i][0][2], question: q, answer: 'False', questionText: questions[q]
              });
            }
            break;
          case "T":
            ++n;
            break;
        }
      }
      // Add scale results to scale table
      // T score table must be defined, otherwise this is a critical item
      if (tscale !== undefined) {
        // Capture K for future use
        if (scales[i][0][0] === "K") { k = rawscore; }
        // If there is a K correction, use it
        if (tscale[0]) {
          // Adjust with K
          kscore = k * tscale[0] + rawscore;
          // Round off and make integer
          kscore = Math.floor(kscore + 0.5);
          // T score lookup of corrected score
          tscore = tscale[kscore + 1];
          // No K correction
        } else {
          // K score is undefinded
          kscore = undefined;
          // T score lookup of raw score
          tscore = tscale[rawscore + 1];
        }
        // Calculate percent answered
        percent = n * 100 / (scales[i][1].length + j);
        // Append results to score table

        tscoreArray[i] = tscore;

        // append_tr(scale_table, scales[i][0][1], scales[i][0][2], rawscore, kscore === undefined ? " " : kscore, tscore, percent.toPrecision(3));
        // 20240823 尝试在tscore为undefined时，显示别的东西？
        append_tr(scale_table, scales[i][0][1], scales[i][0][2], rawscore, kscore === undefined ? " " : kscore, tscore === undefined ? "过高或过低" : tscore, percent.toPrecision(3));
        technicalScaleRows.push({
          scale: scales[i][0][1], name: scales[i][0][2],
          rawScore: rawscore, kScore: kscore === undefined ? null : kscore,
          usTScore: tscore === undefined ? null : tscore,
          percentAnswered: Number(percent.toPrecision(3)),
          note: tscore === undefined ? 'out-of-range' : null
        });

  
        // Update profile elevation for the 8 scales
        switch (scales[i][0][1]) {
          case "Hs":
          case "D":
          case "Hy":
          case "Pd":
          case "Pa":
          case "Pt":
          case "Sc":
          case "Ma":
            pe += tscore;
            break;
        }
      }
    }

    // 这个居中死活调不好，爷不要啦，干
    // // Convert profile elevation sum to average (divide by number of scales)
    // pe /= 8;
    // // Show profile elevation in page
    // append_text("Profile Elevation: " + pe.toPrecision(3));
  
    // // Show an answer summary to allow for copy & paste of answers
    // append_text("Answer Summary");
    // s = "";
    // for (q = 1; q < questions.length; ++q) {
    //   s += ans[q];
    //   if (s.length >= 75) {
    //     append_text(s);
    //     s = "";
    //   }
    // }
    // if (s.length) { append_text(s); }
  
    // Restore mouse pointer
    document.body.style.cursor = "auto";


    /* 2023.11.16 尝试对undefined值做出警告 */
    // 所有需要的值都在tscoreArray中
    // 根据下面画图的函数推断，L F K对应的脚标应当是3 0 4
    // 不过L好像不会是undefined？记不清了，先写两个的编码吧，要不然太麻烦。有点懒。
    let encodeLFK; //从硬件编码里面找到的灵感
    // if(tscoerArray[3] === undefined && tscoreArray[0] === undefined && tscoreArray[4] === undefined){
    //   encodeLFK = 1
    // }
    if(tscoreArray[0] === undefined && tscoreArray[4] === undefined){
      encodeLFK = 0b11;
    }else if(tscoreArray[0] === undefined && tscoreArray[4] !== undefined){
      encodeLFK = 0b10;
    }else if(tscoreArray[0] !== undefined && tscoreArray[4] === undefined){
      encodeLFK = 0b01;
    }else{
      encodeLFK = 0b00;
    }

    switch (encodeLFK) {
      case 0b01:
        alert("侦测到您的K值是undefined，您可能没能很好理解题意，导致了误选。您的数据已经超出了量表的衡量范围。详见github issue   （https://github.com/MMPI-CHN/MMPI-CHN.github.io/issues/3）");
        break;
      case 0b10:
        alert("侦测到您的F值是undefined，您可能没能很好理解题意，导致了误选。您的数据已经超出了量表的衡量范围。详见github issue   （https://github.com/MMPI-CHN/MMPI-CHN.github.io/issues/3）");
        break;
      case 0b11:
        alert("侦测到您的F与K值是undefined，您可能没能很好理解题意，导致了误选。您的数据已经超出了量表的衡量范围。详见github issue   （https://github.com/MMPI-CHN/MMPI-CHN.github.io/issues/3）");
        break;
      case 0b00:
      default:
        // 
        break;
    }

    /* 突然想到的另一个优化点：万一他们临床量表也出了问题呢？ */
    /* 不过这里需要分性别。Mf的脚标是分男女的。 */
    /* 只选取某几个关键值侦测 */
    // Female： 6 7 8 9 11 12 13 14 15 16
    // Male： 6 7 8 9 10 12 13 14 15 16
    // 暂时不管内容量表。项太多了，不少项我都不认识。
    if(gender === 0){
      // Male
      if(tscoreArray[6] === undefined || tscoreArray[7] === undefined || 
        tscoreArray[8] === undefined || tscoreArray[9] === undefined || 
        tscoreArray[9] === undefined || tscoreArray[10] === undefined || 
        tscoreArray[12] === undefined || tscoreArray[13] === undefined || 
        tscoreArray[14] === undefined || tscoreArray[15] === undefined || 
        tscoreArray[16] === undefined){
          alert("侦测到您的临床量表中有值是undefined，您可能没能很好理解题意，导致了误选。您的数据已经超出了量表的衡量范围。详见github issue   （https://github.com/MMPI-CHN/MMPI-CHN.github.io/issues/3）");
      }
    }else{
      // Female
      if(tscoreArray[6] === undefined || tscoreArray[7] === undefined || 
        tscoreArray[8] === undefined || tscoreArray[9] === undefined || 
        tscoreArray[9] === undefined || tscoreArray[11] === undefined || 
        tscoreArray[12] === undefined || tscoreArray[13] === undefined || 
        tscoreArray[14] === undefined || tscoreArray[15] === undefined || 
        tscoreArray[16] === undefined){
          alert("侦测到您的临床量表中有值是undefined，您可能没能很好理解题意，导致了误选。您的数据已经超出了量表的衡量范围。详见github issue   （https://github.com/MMPI-CHN/MMPI-CHN.github.io/issues/3）");
        }
    }


    lastScoreDetails = { scales: technicalScaleRows, criticalItems: criticalItemRows };

    // 根据性别，打出效度量表、临床量表及内容量表的剖析图。可能还会添加特殊项目量表。
    start_to_creat_profile(tscoreArray);

    // 根据结果（T分），打出对应的诊断。以表格方式呈现。
    // start_to_print_result(tscoreArray);

    // Debug...
    start_to_print_result(resultArray, tscoreArray, technicalTables);
  }
  
  // Read status of radio button group and return value of selected button
  function radio_value(rb) {
    if (!rb) { return; }
    for (let i = 0; i < rb.length; i++) {
      if (rb[i].checked === true) {
        return rb[i].value;
      }
    }
  }
  
  // Fill the answer array with radio button state and score
  function score_rb(form) {
    ans = [undefined];
    // 2026-09 修复：短卷只读前 370 题，其余留空（不再伪造成 197 个 "?"）
    const __limit = longform ? questions.length : (short_form_question_count() + 1);
    for (let i = 1; i < __limit; ++i) {
      let rbv = radio_value(form.elements["Q" + i]);
      if (rbv) {
        ans.push(rbv);
      } else {
        ans.push("?");
      }
    }
    score();


    /* 2023.11.16 尝试对undefined值做出警告 */
    // 看了一眼，好像要到score()这个函数里面去找变量

    // 20230525凌晨加的
    // 创建图片元素
    var img = document.createElement('img');
    img.src = './money.png';
    img.alt = '支付宝收款码';

    // 设置图片样式
    img.style.width = '15%'; // 设置宽度为50%
    img.style.display = 'block'; // 设置为块级元素
    img.style.margin = 'auto'; // 设置居中对齐

    // 插入三个空白行
    resultTarget().appendChild(document.createElement('br'));
    resultTarget().appendChild(document.createElement('br'));
    resultTarget().appendChild(document.createElement('br'));

    // 将图片元素添加到文档中
    resultTarget().appendChild(img);

    resultTarget().appendChild(document.createElement('br'));
    resultTarget().appendChild(document.createElement('br'));
    const supportLines = [
      '如果我业余时间的工作或多或少对您有一些帮助，可以用支付宝扫描上方二维码付款，让我知道我的工作或许是有意义的。',
      '观心自在，欢喜随缘，多少无谓。'
    ];
    for (const text of supportLines) {
      const line = document.createElement('span');
      line.textContent = text;
      line.style.display = 'block';
      line.style.textAlign = 'center';
      line.style.color = '#B0C4DE';
      line.style.fontFamily = 'KaiTi';
      resultTarget().appendChild(line);
    }
  }
  
  // 20240823 尝试在“界面”中把结果字符串打出来给用户看，并且附到邮件中发给我
  var global_ans;

  // Fill the answer array from text and score
  function score_text(anstext) {
    //alert("Score Text: "+anstext.length);
    ans = [undefined];
    let n = 1;
    // Check each character of text
    for (let i = 0; i < anstext.length; ++i) {
      // Ignore control characters (0 to 31) and space (32)
      if (anstext.charCodeAt(i) > 32) {
        // Convert character to 'T','F' or '?'
        let a;
        switch (anstext.charAt(i)) {
          case "T":
          case "t":
          case "Y":
          case "y":
          case "X":
          case "x":
            a = "T";
            break;
          case "F":
          case "f":
          case "N":
          case "n":
          case "O":
          case "o":
            a = "F";
            break;
          case "?":
          case "-":
            a = "?";
            break;
          default:
            a = undefined;
            break;
        }
        // Save valid answer in answer array
        if (a) {
          ans.push(a);
          ++n;
        }
      }
    }
    alert((n - 1) + " answers entered");
    // If too few valid characters where processed, fill the remaining answers with '?'
    for (; n < questions.length; ++n) { ans.push("?"); }

    // // 20240823 拷贝所有的“结果”，注意附上性别
    // global_ans = ans;
    // // global_ans = gender.toString() + ans;

    // Score it
    score();
  }
  
  // Set the test gender - called by onclick() event in the form
  function set_gender(g) {
    gender = g;

    // 2024.5.14 尝试加一个不可见的问题，并且通过性别那里的onclick在这里标注出来
    // 0是男性 1是女性 3是Error
    const form = document.getElementById("select_all");
    form.elements['invisible_question'].value = g;

    //alert("gender: "+g);
  }
  
  // Set the test length - called by onclick() event in the form
  // 2026-09 修复：原实现只切换了 div 的显示，从未更新 longform 变量，
  // 导致选择"短卷"时计分仍按 567 题进行，第 371~567 题全部计为 "?"（197 个未答），
  // CS 计数飙升、内容量表原始分接近 0，整张剖析图作废。
  function use_long_form(lf) {
    longform = lf;
    let lfd = document.getElementById("longformdiv");
    lfd.style.display = lf ? "inline" : "none";
  }

  // 短卷（前 370 题）可有效计分的量表：13 个基础量表（L F K 1-0）最大题号 <= 370。
  // 内容量表与 Fb 依赖 371 题以后的项目，短卷下无效，必须不予呈现。
  function short_form_question_count() { return 370; }
  
  // Change question display only; keep answer controls, scoring and reports intact.
  function set_question_language(mode) {
    if (mode !== "both" && mode !== "en" && mode !== "zh") return false;
    document.body.setAttribute("data-question-language", mode);
    var selector = document.getElementById("question-language");
    if (selector) selector.value = mode;
    return true;
  }

  function my_doc_write_all_questions() {
    for (var i = 1; i < questions.length; ++i) {
      my_doc_write_question("Q" + i, i, questions[i], questions_zh[i]);
      if (i === 370) { document.write("<div id=\"longformdiv\">"); }
    }
    if (i > 370) { document.write("<\/div>"); }
  }
  
  function my_doc_write_question(name, number, text, text_zh) {
    document.write('<span class="question-number">' + number + '. </span>');
    document.write('<span class="question-text--en" lang="en">' + text + '<br></span>');
    document.write('<span class="question-text--zh" lang="zh-CN">' + text_zh + '<br></span>');

    /* 下面这行是原版。现在为了debug，加一个checked标签使该选项默认选中 */ 
    document.write("<span class=\"answer-options\">");
    document.write("<label class=\"answer-option\"><input type=\"radio\" id=\"" + name + "\" name=\"" + name + "\" value=\"T\" required=\"required\"><span class=\"answer-option__surface\"><span class=\"question-ui--zh\" lang=\"zh-CN\">符合</span><span class=\"question-ui--en\" lang=\"en\">True</span></span></label>");

    /* For debugging... */
    // document.write("<input type=\"radio\" id=" + name + " name=\"" + name + "\" value=\"T\" required=\"required\" checked=\"checked\"><label for=" + name + ">是</label>");

    // document.write("<input type=\"radio\" name=" + name + " value=\"T\" >是");
    // document.write("<input type=\"radio\" name=" + name + " value=\"F\">否");
    document.write("<label class=\"answer-option\"><input type=\"radio\" id=\"Not_" + name + "\" name=\"" + name + "\" value=\"F\" required=\"required\"><span class=\"answer-option__surface\"><span class=\"question-ui--zh\" lang=\"zh-CN\">不符合</span><span class=\"question-ui--en\" lang=\"en\">False</span></span></label>");
    document.write("</span><br><br>");
  }



  // var ans_str = "FTTTTFFFFFTTFTTTTTFFFFTFTTFTTFTTTTTTFFFTTTTFTFFFTFFTTFTTTFTTTTFTTTTFFFFFFFTTTFFFFFFTFFTTTFTFFTTFFFTTTFFFFFTFFTFFFTTTFFFFFFTFTFFTFFTFFTTTFTTFFTFTTFTFFFFTTTFFTTFFFFTFTTTFTTTFTTFFTTTTFFTFFFTFTTTFTFTTTTFFFFFFTTFFTTFTFFFTTFTTFFTFTTTFTTFFFTFTFTTFTFTFTTFFFFFFTFFTTFTTFTFFTTFFFTFTFFTFTFTTTTTTFTFFTFTFFTFFFFFFFTFFFFFFFTTTFTFFFFFTFTFTTTTFFFFTTTTTFFTFFFTTTFFTTTFTFFTFFTTFFTFFFTTTTFTFTTTFTFFTFFTFTFFTTTFTFTFTTTFFTTTFTFFFTTTFTFTFTFTTFTTFFTTTFFTFTFFTTTTTFTTFFFTTFFFTFFTTFTFTFTTTFFTTTFTTFTFFFTTFTFTTFTTFTTFFTTFTFFFTTTFTFTFFTFTFTTTFFFFFTTFFTTTFTTTFTFFTTFFFTFTTFTTTFFFFFFTTFFFFTFFFTTFF"

  var ans_str = "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF"

  // var ans_str = "TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT"
  
  var ans_debug = ans_str.split("");


  function my_test() {
    // Change mouse pointer to wait indicator
    // This does not seem to work because JavaScript blocks the UI message pump :(
    // document.body.style.cursor = "wait";
  
    // Variable declarations
    let i, j, tscale, q, n, s, rp;
    let k, rawscore, kscore, tscore, percent;
    let t_cnt, f_cnt, cs_cnt, pe;


    let tscoreArray = [];
  
    // Make the scale and critical item tables
    let scale_table = make_table("Scale", "Scale Description", "Raw Score", "K Score", "T Score", "% Answered");
    let ci_table = make_table("Scale", "Scale Description", "Question", "Answer", "Question Text");
  
    // Count the number of True, False, and Can't Say answers
    n = longform ? questions.length : 371;
    t_cnt = 0;
    f_cnt = 0;
    cs_cnt = 0;
    for (q = 1; q < n; ++q) {
      switch (ans_debug[q]) {
        case "T":
          ++t_cnt;
          break;
        case "F":
          ++f_cnt;
          break;
        default:
          ++cs_cnt;
          break;
      }
    }
    --q;
  
    // Add T/F/? stats to scale table
    append_tr(scale_table, "True", " ", t_cnt, " ", " ", (t_cnt * 100 / q).toPrecision(3));
    append_tr(scale_table, "False", " ", f_cnt, " ", " ", (f_cnt * 100 / q).toPrecision(3));
    append_tr(scale_table, "?", " ", cs_cnt, " ", " ", (cs_cnt * 100 / q).toPrecision(3));
  
    // Score the TRIN/VRIN scales
    // Iterate the *RIN scales
    for (i = 0; i < rin.length; ++i) {
      // Start with default score
      rawscore = rin[i][0][2];
      // Iterate all the answer pairs
      for (j = 0; j < rin[i][1].length; ++j) {
        // Get reference to answer pair
        rp = rin[i][1][j];
        // If answers match, update the raw score
        if (ans_debug[rp[0]] === rp[1] && ans_debug[rp[2]] === rp[3]) {
          rawscore += rp[4];
        }
      }
      // Append results to scale table
      append_tr(scale_table, rin[i][0][0], rin[i][0][1], rawscore, " ", rin[i][2 + gender][rawscore], " ");
    }
  
    // Score the scales and critical items
    k = 0;
    pe = 0;
    // Iterate all the scales
    for (i = 0; i < scales.length; ++i) {
      n = 0;
      rawscore = 0;
      // Get the T score table, critcal items will not have this (undefined)
      tscale = scales[i][3 + gender];
      // Iterate the True question list
      for (j = 0; j < scales[i][1].length; ++j) {
        // Get the question number
        q = scales[i][1][j];
        // Act upon the answer to that question
        switch (ans_debug[q]) {
          // True
          case "T":
            // Increment the answer count
            ++n;
            // Increment raw score only if True
            ++rawscore;
            // If this is a critcal item, add it to the critical items table
            if (tscale === undefined) {
              append_tr(ci_table, scales[i][0][1], scales[i][0][2], q, "True", questions[q]);
            }
            break;
          case "F":
            // Increment the answer count
            ++n;
            break;
        }
      }
      // Iterate the False question list (same procedure as True above)
      for (j = 0; j < scales[i][2].length; ++j) {
        q = scales[i][2][j];
        switch (ans_debug[q]) {
          case "F":
            ++n;
            ++rawscore;
            if (tscale === undefined) {
              append_tr(ci_table, scales[i][0][1], scales[i][0][2], q, "False", questions[q]);
            }
            break;
          case "T":
            ++n;
            break;
        }
      }
      // Add scale results to scale table
      // T score table must be defined, otherwise this is a critical item
      if (tscale !== undefined) {
        // Capture K for future use
        if (scales[i][0][0] === "K") { k = rawscore; }
        // If there is a K correction, use it
        if (tscale[0]) {
          // Adjust with K
          kscore = k * tscale[0] + rawscore;
          // Round off and make integer
          kscore = Math.floor(kscore + 0.5);
          // T score lookup of corrected score
          tscore = tscale[kscore + 1];
          // No K correction
        } else {
          // K score is undefinded
          kscore = undefined;
          // T score lookup of raw score
          tscore = tscale[rawscore + 1];
        }
        // Calculate percent answered
        percent = n * 100 / (scales[i][1].length + j);
        // Append results to score table

        tscoreArray.push(tscore);

        append_tr(scale_table, scales[i][0][1], scales[i][0][2], rawscore, kscore === undefined ? " " : kscore, tscore, percent.toPrecision(3));
  
        // Update profile elevation for the 8 scales
        switch (scales[i][0][1]) {
          case "Hs":
          case "D":
          case "Hy":
          case "Pd":
          case "Pa":
          case "Pt":
          case "Sc":
          case "Ma":
            pe += tscore;
            break;
        }
      }
    }
    // Convert profile elevation sum to average (divide by number of scales)
    pe /= 8;
    // Show profile elevation in page
    append_text("Profile Elevation: " + pe.toPrecision(3));
  
    // Show an answer summary to allow for copy & paste of answers
    append_text("Answer Summary");
    s = "";
    for (q = 1; q < questions.length; ++q) {
      s += ans_debug[q];
      if (s.length >= 75) {
        append_text(s);
        s = "";
      }
    }
    if (s.length) { append_text(s); }
  
    // Restore mouse pointer
    document.body.style.cursor = "auto";

    start_to_creat_profile(tscoreArray);
  }

function start_to_creat_profile(tscoreArray){
  // 只换算图上的点；完整计分表继续显示美国查表 T 分。
  let cnTscoreArray = [];
  Object.keys(MMPI_CN.SCALE_INDEX).forEach(function (key) {
    const index = MMPI_CN.scaleIndex(key, gender);
    cnTscoreArray[index] = MMPI_CN.correctT(key, gender, tscoreArray[index]);
  });
  if(gender === 0){
    creat_trait_profile_1_male(cnTscoreArray);
  }
  else{
    creat_trait_profile_1_female(cnTscoreArray);
  }
  // 2026-09 修复：内容量表全部依赖 371 题以后的项目，短卷下无效，不予呈现
  if (longform) {
    creat_trait_profile_2(cnTscoreArray);
  } else {
    let _w = document.createElement("p");
    _w.style.color = "#FFD700";
    _w.style.textAlign = "center";
    _w.textContent = "您选择了短卷（前 370 题）。内容量表依赖第 371 题以后的项目，因此未予呈现。如需内容量表，请选择长卷重新作答。";
    resultTarget().appendChild(_w);
  }
  // creat_trait_profile_3();
}

/* 效度量表与临床量表的剖析图 */
function creat_trait_profile_1_female(tscoreArray){
  let data = {
    // labels: [scales[3][0][1], "一月", "二月", "三月", "四月", "五月", "六月"],
    // labels: scales,
    labels: [scales[3][0][1], scales[0][0][1], scales[4][0][1], scales[6][0][1], scales[7][0][1], scales[8][0][1], scales[9][0][1], scales[11][0][1], scales[12][0][1], scales[13][0][1], scales[14][0][1], scales[15][0][1], scales[16][0][1]],
    datasets: [
      {
        label: "中国常模近似 T 分",
        fill: false,
        lineTension: 0.025,
        borderRadius: 0,
        backgroundColor: "#FFFFFF",
        borderColor: "#FFFFFF",
        borderCapStyle: "butt",
        borderDash: [],
        borderDashOffset: 0.0,
        borderJoinStyle: "miter",
        pointBorderColor: "rgba(75,192,192,1)",
        pointBackgroundColor: "#fff",
        pointBorderWidth: 1,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: "rgba(75,192,192,1)",
        pointHoverBorderColor: "rgba(220,220,220,1)",
        pointHoverBorderWidth: 2,
        pointRadius: 1,
        pointHitRadius: 10,
        // data: [tscoreArray[3], 65, 59, 80, 81, 56, 55],
        // data: tscoreArray,
        data: [tscoreArray[3], tscoreArray[0], tscoreArray[4], tscoreArray[6], tscoreArray[7], tscoreArray[8], tscoreArray[9], tscoreArray[11], tscoreArray[12], tscoreArray[13], tscoreArray[14], tscoreArray[15], tscoreArray[16]],
      },
    ],
  };
  
  // 配置
  let options = {
    responsive: true,
    title: {
      display: true,
      text: "效度量表与临床量表（中国常模近似 T 分）",
      fontSize: 20,
      fontColor: "white"
    },
    scales: {
      // yAxes: [
      //   {
      //     ticks: {
      //       beginAtZero: true,
      //     },
      //   },
      // ],
      yAxes: [{
        gridLines: {
          // beginAtZero: true,
          color: '#B0C4DE',
          lineWidth: 1
        },
        ticks: {
          min: 30,
          fontSize: 14,
          fontColor: "white"
        },
      }],
      xAxes: [{
        gridLines: {
          color: '#B0C4DE',
          lineWidth: 1
        },
        ticks: {
          fontSize: 14,
          fontColor: "white"
        }
      }]
    },
  };
  
  // 创建图表
  let ctx = document.getElementById("myChart1").getContext("2d");
  let myChart1 = new Chart(ctx, {
    type: "line",
    data: data,
    // backgroundColor: "#FFFFFF",
    options: options,
  });
  profileCharts.push(myChart1);
}


function creat_trait_profile_1_male(tscoreArray){
  let data = {
    // labels: [scales[3][0][1], "一月", "二月", "三月", "四月", "五月", "六月"],
    // labels: scales,
    labels: [scales[3][0][1], scales[0][0][1], scales[4][0][1], scales[6][0][1], scales[7][0][1], scales[8][0][1], scales[9][0][1], scales[10][0][1], scales[12][0][1], scales[13][0][1], scales[14][0][1], scales[15][0][1], scales[16][0][1]],
    datasets: [
      {
        label: "中国常模近似 T 分",
        fill: false,
        lineTension: 0.025,
        borderRadius: 0,
        backgroundColor: "#FFFFFF",
        borderColor: "#FFFFFF",
        borderCapStyle: "butt",
        borderDash: [],
        borderDashOffset: 0.0,
        borderJoinStyle: "miter",
        pointBorderColor: "rgba(75,192,192,1)",
        pointBackgroundColor: "#fff",
        pointBorderWidth: 1,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: "rgba(75,192,192,1)",
        pointHoverBorderColor: "rgba(220,220,220,1)",
        pointHoverBorderWidth: 2,
        pointRadius: 1,
        pointHitRadius: 10,
        // data: [tscoreArray[3], 65, 59, 80, 81, 56, 55],
        // data: tscoreArray,
        data: [tscoreArray[3], tscoreArray[0], tscoreArray[4], tscoreArray[6], tscoreArray[7], tscoreArray[8], tscoreArray[9], tscoreArray[10], tscoreArray[12], tscoreArray[13], tscoreArray[14], tscoreArray[15], tscoreArray[16]],
      },
    ],
  };
  
  // 配置
  let options = {
    responsive: true,
    title: {
      display: true,
      text: "效度量表与临床量表（中国常模近似 T 分）",
      fontSize: 20,
      fontColor: "white"
    },
    scales: {
      // yAxes: [
      //   {
      //     ticks: {
      //       beginAtZero: true,
      //     },
      //   },
      // ],
      yAxes: [{
        gridLines: {
          // beginAtZero: true,
          color: '#B0C4DE',
          lineWidth: 1
        },
        ticks: {
          min: 30,
          fontSize: 14,
          fontColor: "white"
        },
      }],
      xAxes: [{
        gridLines: {
          color: '#B0C4DE',
          lineWidth: 1
        },
        ticks: {
          fontSize: 14,
          fontColor: "white"
        }
      }]
    },
  };
  
  // 创建图表
  let ctx = document.getElementById("myChart1").getContext("2d");
  let myChart1 = new Chart(ctx, {
    type: "line",
    data: data,
    // backgroundColor: "#FFFFFF",
    options: options,
  });
  profileCharts.push(myChart1);
}



/* 内容量表的剖析图 */
function creat_trait_profile_2(tscoreArray){
  let data = {
    // labels: [scales[3][0][1], "一月", "二月", "三月", "四月", "五月", "六月"],
    // ANX对应下标48，内容量表共15个条目，48 + 15 - 1 = 62
    labels: [scales[48][0][1], scales[49][0][1], scales[50][0][1], scales[51][0][1], scales[52][0][1], scales[53][0][1], scales[54][0][1], scales[55][0][1], scales[56][0][1], scales[57][0][1], scales[58][0][1], scales[59][0][1], scales[60][0][1], scales[61][0][1], scales[62][0][1]],
    datasets: [
      {
        label: "中国常模近似 T 分",
        fill: false,
        lineTension: 0.025,
        borderRadius: 0,
        backgroundColor: "#FFFFFF",
        borderColor: "#FFFFFF",
        borderCapStyle: "butt",
        borderDash: [],
        borderDashOffset: 0.0,
        borderJoinStyle: "miter",
        pointBorderColor: "rgba(75,192,192,1)",
        pointBackgroundColor: "#fff",
        pointBorderWidth: 1,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: "rgba(75,192,192,1)",
        pointHoverBorderColor: "rgba(220,220,220,1)",
        pointHoverBorderWidth: 2,
        pointRadius: 1,
        pointHitRadius: 10,
        // data: [tscoreArray[3], 65, 59, 80, 81, 56, 55],
        data: [tscoreArray[48], tscoreArray[49], tscoreArray[50], tscoreArray[51], tscoreArray[52], tscoreArray[53], tscoreArray[54], tscoreArray[55], tscoreArray[56], tscoreArray[57], tscoreArray[58], tscoreArray[59], tscoreArray[60], tscoreArray[61], tscoreArray[62]],
      },
    ],
  };
  
  // 配置
  let options = {
    responsive: true,
    title: {
      display: true,
      text: "内容量表（中国常模近似 T 分）",
      fontSize: 20,
      fontColor: "white"
    },
    scales: {
      // yAxes: [
      //   {
      //     ticks: {
      //       beginAtZero: true,
      //     },
      //   },
      // ],
      yAxes: [{
        gridLines: {
          // beginAtZero: true,
          color: '#B0C4DE',
          lineWidth: 1
        },
        ticks: {
          min: 30,
          fontSize: 14,
          fontColor: "white"
        },
      }],
      xAxes: [{
        gridLines: {
          color: '#B0C4DE',
          lineWidth: 1
        },
        ticks: {
          fontSize: 14,
          fontColor: "white"
        }
      }]
    },
  };
  
  // 创建图表
  let ctx = document.getElementById("myChart2").getContext("2d");
  let myChart2 = new Chart(ctx, {
    type: "line",
    data: data,
    // backgroundColor: "#FFFFFF",
    options: options,
  });
  profileCharts.push(myChart2);
}

// Debug...
var myArray = [
  ["apple", "苹果"],
  ["banana", "香蕉"],
  ["orange", "橙子"],
  ["grape", "葡萄"],
  ["watermelon", "西瓜"]
];

// 按显示的近似中国 T 分选档，每档第一个值是包含边界的上限。Mf 另有供女性计分使用的一组说明。
var resultArray = [
  ["L（装好）", [
    [40, "受测者可能过分强调自己的异常和不适，也可能比较自信而独立，或采取了固定答「是」的方式。可以结合 TRIN 和其他效度指标看看是哪种情形。"],
    [46, "这个分数低于手册所述的日常施测常见范围，介于该范围与简表的低分段之间。可结合作答方式和其他效度指标理解。"],
    [57, "这是手册正文描述的日常施测中常见的分数范围。作答情境会影响分数，答卷效度还需结合其他指标判断。"],
    [59, "这个分数略高于手册所述的日常施测常见范围，介于该范围与下一档之间。可结合作答情境和其他效度指标理解。"],
    [69, "受测者可能在回答问题时采取了「自我防御」的反应定势，也可能较为保守、循规蹈矩，对自己要求较高，标准比较僵化。请结合其他效度指标及作答情境来看。"],
    [79, "测验结果的有效性有疑问。受测者可能很少承认自己的缺点，过分强调自己符合道德准则，也可能答得比较随意。请结合其他效度指标核对作答是否前后一致。"],
    [Infinity, "请重点复核测验结果的有效性。受测者可能有意「装好」，对自己的描述过于完美，也可能对测验有抵触感，或较少认识到自己的不足。请结合其他效度指标再看结果。"]
  ]],
  ["F（装坏）", [
    [44, "受测者可能比较顺从、保守，也可能在作答时淡化自己的困难，给人留下较好的印象。请结合其他效度指标和作答情境来判断。"],
    [55, "这一分数范围在一般施测中也可见，可能包含对一些不寻常经历或感受的报告。答卷是否适合解读，还需结合其他效度指标。"],
    [70, "受测者可能不希望被认为是传统型的，有较强的政治、社会或宗教信念。也可能对自己要求苛刻，回答问题时极为坦率，或确实有一些心理困扰。请结合其他效度指标来看。"],
    [90, "测验的效度有疑问。受测者可能夸大自己的问题，也可能确有较明显的困扰，或在答题时一味选择「是」。在青年人中，有时也可能与自我认同方面的困扰有关。请结合 TRIN、其他效度指标和实际情况判断。"],
    [Infinity, "请先复核整份答卷是否适合解读。受测者可能是随意答题，遇到较严重的阅读或理解困难，或有意夸大自己的问题。若作答前后一致，高分也可能和实际的严重困扰有关。可以先检查 VRIN、TRIN 和漏答情况。"]
  ]],
  ["K（防御）", [
    [40, "受测者的自我防御倾向可能较低，可能对施测者很坦率，或是在寻求帮助。也要留意是否过分强调困扰，或采取了固定答「是」的方式。可结合 TRIN 和其他效度指标来看。"],
    [46, "这个分数偏低一些，介于简表所列的低分段和手册正文所述的常见范围之间。可结合作答方式和其他效度指标理解。"],
    [55, "这一分段位于手册正文描述的常见范围内。书中提到可能表现出适度的情绪控制和应对能力。答卷效度仍需结合其他指标判断。"],
    [70, "受测者可能有一定的自我防御倾向，未察觉或较少承认自己有心理困扰。也可能十分独立，不愿寻求帮助。需要结合其他量表和实际情况理解。"],
    [Infinity, "受测者可能有很强的自我防御倾向，可能在「装好」，也可能有较强的自我抑制或缺乏感情投入。还可留意是否一味答「否」，或者希望在当时的测验情境中给人留下好印象。请结合其他效度指标判断。"]
  ]],
  ["Hs（疑病）", [
    [35, "很低的分数有时见于对自己的健康很有信心、常到问题变得比较严重才注意到疼痛或不适的人。也可能与情绪低落时不太关心自己的身体有关。应结合实际健康状况和其他量表理解。"],
    [44, "这一分段可能反映对身体功能和不适的关注较少。如果其他临床量表都没有超过 60 分，手册还提到，可能显得较自立、机敏或精力充沛。"],
    [55, "这个分数在常模平均水平附近，位于手册所述的低分与升高区间之间。可结合实际的身体感受、健康状况和其他量表来看。"],
    [59, "这一分段可关注实际存在的身体不适，也可了解压力是否伴随身体症状、情绪是否较少表达。有躯体不适时，手册还提示可合看 D 量表。"],
    [64, "受测者可能较关注自身的身体变化，常有说不清具体位置的躯体不适。也可能对生活中的不顺留意较多，感到不满，希望得到他人的关注和关心。请结合实际健康状况理解。"],
    [Infinity, "受测者可能过分关注身体，常报告说不清楚的躯体症状，如胃部不适、疲劳和疼痛。也可能感到不满、悲观，常诉苦、诉怨，希望他人关注和关心。有些人对他人较为挑剔，会间接表达不满，工作或学习效率也可能降低。解释时需要了解实际的健康状况。"]
  ]],
  ["D（抑郁）", [
    [45, "如果其他量表也没有升高，受测者可能比较警觉、开朗、积极而有自信，有幽默感，给人的印象是热情和友善。"],
    [55, "这个分数在常模平均水平附近，介于手册所述的低分段和升高区间之间。可以结合实际的情绪、精力变化和其他量表来看。"],
    [59, "这一分段可能表现为较内省，遇到差错时容易自责。有些人也会表现得认真、害羞或自信不足。解读时应结合其他量表。"],
    [64, "受测者可能易于担忧，自觉无用或难以适应外界，常有失败感。也可能比较内向，害羞、退缩，与外界保持距离，少与人交往。行事可能谨小慎微、循规蹈矩，难以做出决定。有人过分自控，为避免冲突而忍让，也有人有参与心理治疗的动机。"],
    [Infinity, "受测者可能情绪低落、不愉快，对未来悲观失望，常感到自卑、缺乏自信或有负罪感。也可能容易疲倦、精力不足，报告多种躯体不适，有时易怒、紧张，内心难以松弛。应结合这些感受的实际情况和其他量表理解。"]
  ]],
  ["Hy（癔症）", [
    [45, "这一低分段有时见于比较务实、说话直接的人，表达方式也可能显得生硬。若其他临床量表都没有超过 65 分，且只有 Hy 处于低分，可从务实、直率的应对方式理解。若其他量表明显升高，则需要看整张剖析图。"],
    [55, "这个分数在常模平均水平附近，位于手册所述的低分与升高区间之间。可以结合平时应对压力的方式、身体感受和其他量表来看。"],
    [59, "可能较乐观、重视成就，或愿意参与社交活动。有些人会尽量回避冲突，少表达不快，压力大时可能出现短暂的身体不适。"],
    [64, "受测者可能显得不够成熟、孩子气，比较以自我为中心，期待他人关注，有时用间接的方式争取注意，较少公开表达敌意或不满。社交时也可能友善、健谈。可留意人际交往的深浅，以及受测者对自己行为原因的了解。"],
    [Infinity, "受测者遇到压力时可能出现各种躯体症状，例如头痛、胸痛和乏力。症状有时突然出现，又突然消失，受测者也可能说不清原因。有些人还会有持续的焦虑、紧张和情绪低落。应结合不适的实际经过和身体状况来理解。"]
  ]],
  ["Pd（反社会）", [
    [45, "可能偏好熟悉的做法和稳定的安排，较少冒险。有些人在决定怎样行动时较依赖他人的肯定，也可能比较坚持已有规则和传统。"],
    [55, "这个分数在常模平均水平附近，位于手册所述的低分与升高区间之间。可以结合实际的人际关系、行动方式和其他量表来看。"],
    [59, "这一分段可能伴随较多精力、独立思考、主动交往或愿意尝试。遇到挫折时，有些人也较容易急躁或采取冲动的做法。"],
    [64, "受测者可能比较外向、健谈，表情丰富自然，也可能爱表现，不大留意别人的需要。开始时可能很讨人喜欢，但较难与他人形成深入、相互关怀的关系。有些人也会感到空虚、无聊，对生活不满意，或较容易通过讽刺、挖苦和抗拒来表达不满。"],
    [Infinity, "受测者可能有抗拒权威的行为，常吵闹，把问题归咎于他人，在家庭、学业、工作或其他人际关系中遇到问题。也可能做事缺少计划，较少考虑后果，容易冲动、冒险，对挫折的容忍度较低，或较难从过去的经历中吸取教训。应结合实际行为和情境来看。"]
  ]],
  ["Mf（男性女性化或女性男性化）", [
    [39, "受测者可能较强烈地认同当时社会通常所说的男性价值观，比较看重力量、体能或竞争，兴趣范围也可能比较集中。"],
    [45, "这个分数在手册所述的 46–55 分范围以下。受测者可能更偏好当时社会通常认为是男性化的兴趣或活动，比较在意表现出传统的男子气概。"],
    [55, "这个分数在常模平均水平附近。手册提到，这一分数范围内的受测者可能表现出较传统的男性化兴趣。"],
    [59, "这个分数略高于常模平均水平，处于手册正文的 46–55 分段与简表下一档之间。可以结合实际的兴趣和活动偏好来理解。"],
    [64, "受测者可能比较敏感，对他人较宽容，也可能喜欢照料儿童或宠物。有些人做事较随和，较少与人争强。"],
    [69, "受测者可能有较多审美或艺术方面的兴趣，重视思想上的探索，也可能喜欢思考、想象，兴趣较广。解释时要考虑受教育的情况和文化背景。"],
    [Infinity, "受测者的兴趣和活动方式可能与手册所指的传统男性兴趣有所不同。有些人更喜欢审美、思考或想象方面的活动，较少追求竞争。解释时要考虑受教育的情况和文化背景。"]
  ], [
    [39, "受测者可能偏好当时的社会习惯中通常被看作女性化的兴趣。解读时应结合教育、文化背景和本人实际的兴趣。"],
    [59, "在这一分数范围，受测者可能较敏感、体贴、宽容，也可能有自己的想法，做事果敢。部分人喜欢照料儿童或宠物。宜结合实际的兴趣和生活背景理解。"],
    [64, "这个分数高于常模平均水平，介于简表的 40–59 分段和高分段之间。宜结合受测者实际的兴趣和活动偏好来理解。"],
    [Infinity, "受测者可能较独立、自信、主动，有竞争心，也可能喜欢当时社会通常认为偏男性化的运动或活动。按手册的提示，解释这一量表的女性分数应谨慎，需结合当事人的经历和文化背景。"]
  ]],
  ["Pa（偏执）", [
    [35, "很低的分数有不同解释，可能与较少怀疑别人有关，也可能反映作答十分谨慎。手册提示，若 Pa 小于 35 且为临床量表最低分，至少还有一项临床量表高于 65，同时 L 和 K 都高于 60 且高于 F，应结合这组条件和实际情境复核。"],
    [55, "这个分数介于手册单列的很低分段与升高区间之间。可结合实际的人际交往体验和其他量表来理解。"],
    [59, "可能较在意他人的看法，对人际冲突或不公平的体验较敏感，在某些场合也可能比较戒备。请结合当时的交往环境和实际经历来看。"],
    [64, "受测者可能因对他人有所不满而容易发生冲突，常强调道理、原则或理性，不太愿意谈论情绪。建立长久、相互信任的关系有时也比较困难。"],
    [79, "受测者可能对他人的行动过于敏感，反应较强，容易觉得自己受到不公平的对待。有些人会责怪他人，对他人怀有疑虑或戒备，不满时也容易争辩。"],
    [Infinity, "应先核对答卷效度。受测者可能觉得自己被愚弄、被亏待或被针对，也可能有思维间断、被害妄想等体验。有些人还会表现得易怒、不满或妒忌。应结合实际经历和其他量表理解。"]
  ]],
  ["Pt（精神衰竭）", [
    [35, "这个分数处于很低的一端。手册对稍高一些的低分另有说明。这里宜结合受测者实际的紧张、担忧体验和其他量表一起看。"],
    [44, "这一分段有时见于较能放松、较少担忧的人。有些人也可能在安排事务时较有自信，较少感到压力。"],
    [55, "这个分数在常模平均水平附近，位于手册所述的低分与升高区间之间。可结合实际的紧张、担忧体验和其他量表来看。"],
    [59, "如果 K 没有明显升高，这一分段可能与受压时出现的间歇性焦虑和担忧有关。如果 K 明显升高，也可能反映面对忧虑或恐惧时具有较强的应对能力。"],
    [64, "受测者可能较关注整洁、秩序以及细枝末节，并喜欢用固定的方式完成任务。有时难以做出决定，对一些事情思虑过多。也可能比较害羞，常担心自己能否被他人接受，或习惯用理智化的方式来思考问题。"],
    [79, "受测者可能对自己、对他人的要求都很高，过分追求完美，较强调道德和规范。也可能表现得比较僵化，容易有抑郁感或负罪感。"],
    [Infinity, "受测者可能焦虑、紧张、易烦恼，坐卧不宁，难以集中注意力。也可能常沉思或反复想到同一些事情，感到不安全、自卑，常怀疑、苛求或贬低自己。宜结合答卷效度、实际体验和其他量表一起理解。"]
  ]],
  ["Sc（精神分裂）", [
    [45, "这个低分段的受测者可能比较有实际生活经验，在行为和日常生活中比较保守，也较少内省和思索。通常较为尽责、可靠、谨慎，也可能比较刻板。解释时应结合其他量表。"],
    [59, "这个分数位于手册所述的低分段和升高区间之间。可结合整张剖析图及实际经历来理解。"],
    [64, "这个分数较常模平均水平高，介于平均水平和手册为 Sc 单列的高分段之间。可结合其他量表及实际经历来理解。"],
    [69, "受测者可能生活方式与众不同，不大合群，与他人疏远，往往保持距离。也可能显得冷淡、自卑，对许多事提不起兴趣，遇到压力时容易依靠幻想或白日梦来应对。有些人还会表现出焦虑、冲动或侵犯行为。"],
    [79, "受测者的举止可能处处与众不同，有些做法与常规相违背。也可能觉得自己并非社会整体的一部分，容易感到孤独，被人误解或不被接受，因而退缩、封闭自己。有些人难以表达情感，常用幻想或白日梦应对压力，也可能出现广泛的焦虑、自卑、喜怒无常或冲动。解释时可结合 Sc 亚量表。"],
    [Infinity, "应先核对答卷效度。在答卷适合解读的情况下，受测者可能在思考和判断上遇到较明显的困难，例如思绪混乱或没有条理，也可能有幻觉或妄想的体验。应结合其他量表和受测者的实际情况理解。"]
  ]],
  ["Ma（轻躁狂）", [
    [35, "这个很低的分数可能反映受测者精力不足，缺乏动力，感到倦怠，也可能与情绪低落有关。还要考虑暂时的疲劳、身体状况和年龄等因素，并结合 D 及整张剖析图理解。"],
    [45, "受测者可能精力偏低，缺乏动力，感到倦怠，有时也缺乏自信。这也可能只是暂时的疲劳或身体不适。手册提到 Ma 分数可能随年龄增长而下降，宜结合年龄和近期的实际情况来看。"],
    [59, "这个分数介于手册所述的低分与升高区间之间。宜结合一段时间里精力、活动和情绪的变化来理解。"],
    [64, "受测者可能开朗、善于社交，喜欢参与活动，有时倾向于主导他人，或反复犯相同的错误。在青年人中，这个分数也可能反映精力充沛、热情、开朗和行动能力强。"],
    [74, "受测者可能精力充足，讲话滔滔不绝，兴趣广泛，做事常不加思考便采取行动。也可能被看成有魄力、有主意的人，但做事虎头蛇尾，容易对日常事务生厌。遇到挫折时可能烦躁、冲动，也可能过于乐观，较少看到自身的局限。"],
    [Infinity, "受测者可能活动过多、话语极快或滔滔不绝，重行动、轻思考。也可能很难抑制冲动，受挫时易怒，或过于乐观，夸大自己的价值和能力。有些人还可能经历阶段性的焦躁或情绪低落，或有幻觉、自大妄想等体验。应结合其他量表以及实际变化来理解。"]
  ]],
  ["Si（社交内向）", [
    [49, "这个分数偏向外向。受测者可能比较开朗，善于交往，喜欢集体活动，与大家在一起时比较自在。应结合平时的社交选择和其他量表理解。"],
    [59, "这个分数在常模平均水平附近或略高，低于简表单列的 60 分档。可结合受测者在社交时的感受、参与活动的意愿和其他量表来看。"],
    [64, "受测者的态度和看法可能较不灵活，有时即使做小事也难以下定决心。也可能容易忧心忡忡，反复思量，或感到自责。"],
    [69, "受测者可能为与别人缺少情感联系而忧虑，比较克制，很少公开表露自己的情感。也可能较严肃、可靠、谨慎、循规蹈矩，按自己的节奏做事，较容易服从权威。"],
    [Infinity, "受测者可能比较社交内向，在独处或与少数好友相处时较能自然放松，在陌生的社交场合容易拘谨、退缩。有些人不容易向他人敞开自己，也对他人如何评价自己比较敏感。"]
  ]]
];

// 这个地方没写好……但是可以正确运行。注意与tscoreArray的下标对应关系
// 2026-09 修复：原数组把 Mf 的下标写死为 11（女性条目）。男性受测者会取 scales[11][3]，
// 那是个空数组，T 分恒为 undefined。
//
// 但这是个【潜伏缺陷，改动前对用户无可见影响】：两张结果表原本都有 if(i===7) continue
// 跳过 Mf（注释写的是"懒得打Mf的表了"），两张剖析图又各自用对了下标（女 11 / 男 10），
// 所以这个错误下标从未被读到。变量名叫 damn 大概就是当年撞上这个问题的痕迹。
//
// 本次修正了下标；另外把 Mf 放进了中国常模表（去掉了那个 continue）——
// 后者是新增行为，不是修 bug。
// 正确下标：10 = Masculinity-Femininity - Male，11 = ... - Female。
function damn_for_gender(g) {
  return [3, 0, 4, 6, 7, 8, 9, (g ? 11 : 10), 12, 13, 14, 15, 16];
}
var damn = damn_for_gender(0);

// damn 的顺序对应的量表代号，供中国常模换算查表用（见 origin_js/mmpi_cn_norms.js）
var CN_KEYS = ["L", "F", "K", "Hs", "D", "Hy", "Pd", "Mf", "Pa", "Pt", "Sc", "Ma", "Si"];

// 打表
function start_to_print_result(resultArray, tscoreArray, technicalTables){
  damn = damn_for_gender(gender);   // 2026-09 修复：按受测者性别取正确的 Mf 下标

  // 主结果只展示按中国样本统计量换算的近似 T 分；美国 T 分保留用于内部换算。
  let table2 = document.createElement("table");
  table2.style.borderCollapse = "collapse";
  table2.style.width = "80%";
  table2.style.tableLayout = "fixed";
  table2.setAttribute("border", "3");
  table2.style.margin = "auto";
  table2.setAttribute("bgcolor", "#B0C4DE");

  // 创建表头行
  let headerRow2 = document.createElement("tr");
  headerRow2.style.borderBottom = "2px solid black";
  table2.appendChild(headerRow2);

  // 创建表头单元格
  let header3 = document.createElement("th");
  header3.textContent = "中国常模近似 T 分";
  header3.style.padding = "8px";
  header3.style.width = "24%";
  header3.style.borderRight = "1px solid black";
  header3.style.color = "black";
  headerRow2.appendChild(header3);

  let header4 = document.createElement("th");
  header4.textContent = "基础解释";
  header4.style.padding = "8px";
  // 20240823尝试引入对“修正分”的描述 
  header4.style.color = "black";
  headerRow2.appendChild(header4);

  // 创建数据行和单元格
  const reportRows = [];
  const basicScales = [];
  for (let i = 0; i < CN_KEYS.length; i++) {
    // 2026-09 重写：原逻辑为"当 T 分 >= 一级阈值时减 8，否则不动"。
    // 该做法有三个问题：(a) 全局常数 -8 在各量表上误差达 ±12 分，且 K / Mf(男) / Ma(女)
    // 方向是反的；(b) 有条件触发造成不连续且非单调 —— 原始分更高的人可能报出更低的 T 分；
    // (c) 无上下界钳位。现改为按已出版的中国全国常模做位置+离散度双参数仿射换算，
    // 依据见 origin_js/mmpi_cn_norms.js 的文件头。
    const __key = CN_KEYS[i];
    const [label, bands, femaleBands] = resultArray[i];
    const displayLabel = __key === "Mf"
      ? (gender ? "Mf（女性男性化）" : "Mf（男性女性化）")
      : label;
    const __tUS = tscoreArray[damn[i]];
    const __tCN = (typeof MMPI_CN !== "undefined") ? MMPI_CN.correctT(__key, gender, __tUS) : null;
    reportRows.push([displayLabel, __tCN]);
    const __cut = (typeof MMPI_CN !== "undefined") ? MMPI_CN.CUTOFF_CN : 60;

    let row = document.createElement("tr");
    row.style.borderTop = "1px solid black";
    table2.appendChild(row);

    let cell1 = document.createElement("td");
    cell1.style.padding = "8px";
    cell1.style.borderRight = "1px solid black";
    cell1.style.verticalAlign = "top";

    if (__tCN === null) {
      // 两种情况必须分开说，否则会误导使用者：
      //   (a) 美国常模 T 分本身算不出来 —— 原始分落在查表范围之外。
      //       美国常模表有地板与天花板：如男性 Mf 的最低可查原始分是 16（T=30），
      //       F 量表最高只查到原始分 28（T=120）。超出即无对应 T 分，这是原表的性质。
      //   (b) 该量表确实没有已出版的中国常模统计量（约 110 个量表属于此类）。
      const __noUS = (__tUS === undefined || __tUS === null || __tUS === "" || isNaN(Number(__tUS)));
      const __hasCNNorm = (typeof MMPI_CN !== "undefined") && MMPI_CN.hasNorm(__key);
      cell1.textContent = displayLabel + " : "
        + (__noUS ? "超出量表范围" : "无中国常模数据");
      cell1.style.color = "#888888";
      row.appendChild(cell1);
      let c2 = document.createElement("td");
      c2.style.padding = "8px";
      c2.style.verticalAlign = "top";
      if (__noUS) {
        c2.textContent = "本量表的原始分落在美国常模查表的范围之外（过高或过低），"
          + "因此既无美国 T 分也无法换算中国 T 分。"
          + (__hasCNNorm ? "（本量表本身是有中国常模数据的。）" : "")
          + " 若您漏答较多，建议补全后重测。";
      } else {
        c2.textContent = "本量表尚无已出版的中国常模统计量，故不做换算。";
      }
      row.appendChild(c2);
      basicScales.push({
        scale: __key, label: displayLabel, tScore: null,
        usTScore: (typeof __tUS === 'number' && isFinite(__tUS)) ? __tUS : null,
        interpretation: c2.textContent
      });
      continue;
    }

    // 八个主要临床量表按取整前的分数判定是否标红。
    const __elevated = ['Hs','D','Hy','Pd','Pa','Pt','Sc','Ma'].indexOf(__key) >= 0
      && MMPI_CN.correctT(__key, gender, __tUS, { round: false }) >= __cut;
    cell1.textContent = displayLabel + " : " + __tCN;
    if (__elevated) { cell1.style.color = "red"; }
    row.appendChild(cell1);

    let cell2 = document.createElement("td");
    cell2.style.padding = "8px";
    cell2.style.verticalAlign = "top";
    const scoreBands = gender && femaleBands ? femaleBands : bands;
    cell2.textContent = scoreBands.find(([upper]) => __tCN <= upper)[1];
    row.appendChild(cell2);
    basicScales.push({
      scale: __key, label: displayLabel, tScore: __tCN,
      usTScore: (typeof __tUS === 'number' && isFinite(__tUS)) ? __tUS : null,
      interpretation: cell2.textContent
    });
  }


  // 创建注释性文字元素
  var span = document.createElement('span');
  var span2 = document.createElement('span2');
  var span3 = document.createElement('a');
  var text = document.createTextNode('中国常模近似T分表按 Cheung, Song & Zhang (1996) 表6-3的中国样本统计量换算，并非官方中国常模查表结果。该表给出男1106人、女1108人在美国常模尺度上的均值与标准差。两参数换算不能验证个人分数或临床分界点的准确性，也不能弥补本项目译文与正版译文不同的影响。'
    + " 基础解释参照《MMPI-2 中文简体字版使用手册》（2021）。解读时请先看答卷效度，再结合整张剖析图和实际情况。部分临床量表的分数在取整前达到 60 时用红色显示。Mf 主要反映兴趣、价值观和性格特点，宜结合教育和文化背景来看。");
  var text2 = document.createTextNode('注意！结果仅供参考！');
  span3.textContent = '查看常模换算的依据、验证过程与已知局限';
  span3.href = 'https://github.com/MMPI-CHN/MMPI-CHN.github.io/blob/main/docs/%E6%8E%A2%E7%B4%A2%E7%BA%AA%E8%A6%81-TLDR.md';
  span3.target = '_blank';
  span3.rel = 'noopener noreferrer';
  span.appendChild(text);

  span2.appendChild(text2);
  
  var span4 = document.createElement('span4');
  var text4 = document.createTextNode('如果有需要，可以保留您的原始选项（以后在本页顶部"已有保存的原始选项？"处整段粘贴，就能直接重新出分）。您做出的选择是（0代表male 1代表female）：' + gender.toString() + ans);
  span4.appendChild(text4);

  // 设置文字样式
  span.style.display = 'block'
  span.style.textAlign= 'center'; // 设置居中对齐
  span.style.color = "#87CEEB";
  span.style.fontFamily = 'KaiTi'; // 设置字体为楷体
  span.style.fontSize = '16px';
  span.style.maxWidth = '1100px';
  span.style.margin = '0 auto';
  span.style.padding = '0 16px';
  span.style.lineHeight = '1.65';
  span2.style.display = 'block'
  span2.style.textAlign= 'center'; // 设置居中对齐
  span2.style.color = "red"; // 设置文字颜色
  span2.style.fontFamily = 'KaiTi'; // 设置字体为楷体
  span2.style.fontSize = '24px';

  span3.style.display = 'block'
  span3.style.textAlign= 'center'; // 设置居中对齐
  span3.style.color = "#87CEEB";
  span3.style.fontFamily = 'KaiTi'; // 设置字体为楷体
  span3.style.maxWidth = '1100px';
  span3.style.margin = '0 auto';
  span3.style.padding = '0 16px';
  span3.style.lineHeight = '1.65';
  span3.style.textDecoration = 'underline';

  span4.style.display = 'block'
  span4.style.textAlign= 'center'; // 设置居中对齐
  span4.style.color = "#B0C4DE"; // 设置文字颜色
  span4.style.fontFamily = 'KaiTi'; // 设置字体为楷体
  span4.style.wordWrap = 'break-word'; // 允许在单词内换行
  span4.style.overflowWrap = 'anywhere';
  span4.style.maxWidth = '1100px';
  span4.style.boxSizing = 'border-box';
  span4.style.margin = '0 auto';
  span4.style.padding = '0 16px';
  span4.style.lineHeight = '1.65';
  
  // 将表格添加到页面中
  // 插入三个空白行
  resultTarget().appendChild(document.createElement('br'));
  resultTarget().appendChild(document.createElement('br'));
  resultTarget().appendChild(document.createElement('br'));

  resultTarget().appendChild(span);
  resultTarget().appendChild(span2);
  resultTarget().appendChild(document.createElement('br'));
  resultTarget().appendChild(span3);

  // 插入三个空白行
  resultTarget().appendChild(document.createElement('br'));
  resultTarget().appendChild(document.createElement('br'));
  resultTarget().appendChild(document.createElement('br'));

  if (typeof append_result_download === 'function') {
    append_result_download(resultTarget(), {
      profiles: profileCharts,
      rows: reportRows,
      english: false,
      longForm: longform,
      female: gender === 1,
      omitted: ans.filter(answer => answer === '?').length,
      answers: ans.slice(1),
      basicScales: basicScales,
      technicalScales: lastScoreDetails ? lastScoreDetails.scales : [],
      criticalItems: lastScoreDetails ? lastScoreDetails.criticalItems : []
    });
  }
  resultTarget().appendChild(table2);

  // 插入三个空白行
  resultTarget().appendChild(document.createElement('br'));
  resultTarget().appendChild(document.createElement('br'));
  resultTarget().appendChild(document.createElement('br'));

  if (technicalTables) {
    resultTarget().appendChild(technicalTables);
    resultTarget().appendChild(document.createElement('br'));
    resultTarget().appendChild(document.createElement('br'));
  }
  resultTarget().appendChild(span4);

}

function showModal() {
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.innerHTML = `
    <div>
      <button type="button" class="modal-close" aria-label="关闭重要提示" onclick="hideModal()">×</button>
      <div class="modal-content">
        <h1>重要提示</h1>
        <div class="modal-notice-full">
          <p>请勿空题！该量表在设计时允许空题，漏答的题数和位置会影响部分量表的计分和结果的可信度。另外，若能理解英文题干（并转化至中文语境），最好不要看中文。MMPI-2 的 567 题版本通常需要至少 40 分钟完成。</p>
          <p>答题、进度保存和计分都在您的浏览器内完成，作答会<b>自动保存在本机浏览器</b>，刷新页面也不会丢失。点击<b>提交测试</b>只在本页查看结果，不发送数据。若愿将作答提供给我们统计，可点<b>发送结果</b>：作答选项和用于计分的性别会通过 Formspree 发给维护者，同时测试结果也会显示在本页，不会跳离页面。</p>
          <p>请认真对待该测验。明尼苏达多相人格测验（MMPI）是一个有理论基础和多年实践的专业量表系列，可以帮助您更好地认识自己。本页使用其中的第二版 MMPI-2。需要注意的是，该量表常用于临床评估，主要着眼于您“<b>也许</b>存在的问题”以及“<b>也许</b>拥有的人格特质”。请结合各个量表理解结果，慎用“某种人格”给自己定性。</p>
          <p>该量表的结果（真的真的）仅供参考。本网站根据您的选择计算分数，中文版按近似中国常模换算 T 分，给出的解释也十分贫瘠且有限。现实中，对该量表做出解释高度依赖于被试的态度、职业，以及一些特殊情景（如近期事件）等。若您希望获得更详细的解答，可以保存我们给出的量表的剖析图，并在日后咨询专业人士。</p>
          <p>出分后您将得到人格剖析图（长卷两张，短卷一张）、您作答的原始数据、关键选项和简略解释（均供参考，建议保存）。点击<b>下载结果图（PNG）</b>可保存剖析图和基础量表分数，点击<b>导出结果（JSON）</b>可保存结构化分数与原始作答。日后想重新计分，可以另存页面底部的原始选项。正如前文所言，请勿过分较真。</p>
          <p>本测验完全<b>免费</b>，结果报告也免费。本项目由我独自开发。若本工具对您有所帮助，欢迎支持项目的后续维护。</p>
        </div>
        <div class="modal-notice-short">
          <p>请尽量使用电脑浏览器完成测验，页面和剖析图更方便查看。手机也可以完成测验并查看结果。请按实际情况作答，尽量答完每一题。</p>
          <p>作答会自动保存在本机。点「提交测试」仅本机出分；点「发送结果」发送作答并同时显示结果。</p>
          <p>测验和结果报告均免费。分数按近似中国常模换算，结果仅供参考。</p>
        </div>
        <p>黑猫！ :D</p>
        <input class="my_button" type="button" value="我已认真阅读并知晓，可以开始测验" onclick="hideModal();">
      </div>
    </div>
  `;
  document.body.appendChild(modal);
}

function hideModal() {
  // 隐藏提示框
  var modal = document.querySelector(".modal");
  document.body.removeChild(modal);
}




function selectAll() {
  // 获取表单元素
  const form = document.getElementById("select_all");

  // 选中所有表单元素中的值
  let inputs = form.querySelectorAll("input[type=\"radio\"]");
  // let value = "T";

  for (let i = 0; i < inputs.length; i++) {
    inputs[i].checked = true;
  }
}

// GPT牛逼
// var form = document.getElementById("myForm");
// var inputs = form.querySelectorAll('input[type="radio"]');
// var value = "male";

// for (var i = 0; i < inputs.length; i++) {
//   if(inputs[i].value === value){
//     inputs[i].checked = true;
//     break;
//   }
// }



// 20240514 尝试在POST的时候进行检查，以减少无用表项的收集。
// 定义validateForm函数，用于在提交表单前进行验证
var ans_dummy = []

function score_rb_dummy(){
  var form = document.getElementById('select_all');
  ans_dummy = [undefined];
    for (let i = 1; i < questions.length; ++i) {
      let rbv = radio_value(form.elements["Q" + i]);
      if (rbv) {
        ans_dummy.push(rbv);
      } else {
        ans_dummy.push("?");
      }
    }
    // done...
}


// 中英文问卷共用 1、3、4 号表单。2 号已停用。
function chooseResultAction() {
  const formIds = ['mgebzeqq', 'myyqajok', 'xoqgvzbr'];
  return 'https://formspree.io/f/' + formIds[Math.floor(Math.random() * formIds.length)];
}

// 点击「发送结果」：异步发送遥测到随机选中的 Formspree 收件表单，并同时在本页出分，不跳离页面。
let lastResultSend = -Infinity;
let resultSendInFlight = false;

function send_results_status(message) {
  const el = document.getElementById('send-results-status');
  if (el) el.textContent = message;
}

function validateForm(event) {
  if (event && event.preventDefault) event.preventDefault();
  const now = performance.now();
  if (resultSendInFlight || now - lastResultSend < 2000) return false;

  var countT = 0;
  var countF = 0;
  var countEmpty = 0;

  score_rb_dummy();

  for (var i = 1; i < ans_dummy.length; i++) {
    if (ans_dummy[i] === 'T') {
      countT++;
    } else if (ans_dummy[i] === 'F') {
      countF++;
    } else {
      countEmpty++;
    }
  }

  var num_of_void = ans_dummy.length - 1 - countT - countF;

  if (countT > 550 || countF > 550 || countEmpty > 550 || num_of_void > 550) {
    alert("提交失败：某个条件超过了限制。（1）值为T的大于550项（2）值为F的大于550项（3）空值超过550项");
    return false;
  }

  const form = document.getElementById('select_all');
  const isEn = !!(document.documentElement &&
    String(document.documentElement.lang || '').toLowerCase().indexOf('en') === 0);
  const url = chooseResultAction();
  form.action = url;
  lastResultSend = now;

  const params = new URLSearchParams(new FormData(form));
  if (!params.has('check')) params.append('check', 'meow~~');

  resultSendInFlight = true;
  const submitButton = form.querySelector('button[type="submit"]');
  if (submitButton) submitButton.disabled = true;
  send_results_status(isEn
    ? 'Sending your answers… Your results are shown below.'
    : '正在发送作答数据…您的测试结果已同时显示在下方。');

  try {
    score_rb(form);
    const results = document.getElementById('score-results');
    if (results && results.scrollIntoView) results.scrollIntoView();
  } catch (error) {
    setTimeout(function () { throw error; }, 0);
  }

  fetch(url, {
    method: 'POST',
    headers: { 'Accept': 'application/json' },
    body: params
  }).then(function (response) {
    if (response.ok) {
      send_results_status(isEn
        ? 'Answers sent — thank you! Your results are shown below and can be downloaded as PNG or exported as JSON.'
        : '已发送，感谢您的数据支持！您的测试结果已显示在下方，可下载结果图（PNG）或导出结果（JSON）。');
    } else {
      send_results_status(isEn
        ? 'Could not send your answers (HTTP ' + response.status + '). Your results below are unaffected — try again later or save them now.'
        : '作答数据发送未成功（HTTP ' + response.status + '）。下方测试结果不受影响，可稍后重试发送，或直接保存／导出结果。');
    }
  }).catch(function () {
    send_results_status(isEn
      ? 'Network error: your answers were not sent. Your results below are unaffected — check your connection and retry, or save them now.'
      : '网络异常，作答数据未能发送。下方测试结果不受影响，可检查网络后重试发送，或直接保存／导出结果。');
  }).finally(function () {
    resultSendInFlight = false;
    if (submitButton) submitButton.disabled = false;
  });

  return false;
}



// 20240514 一劳永逸，尝试模拟点击
// 妈的，gpt搞的……我的每一行都有两个ratio T一个 F一个，所以这个遍历实际上有些问题……
function clickAllToT(formId) {
  // 使用提供的formId获取表单
  var form = document.getElementById(formId);
  if (form) {
      // 遍历表单中的所有元素
      for (var i = 0; i < form.elements.length; i++) {
          var element = form.elements[i];
          // 检查元素是否为单选按钮
          if (element.type === 'radio') {
              // 如果单选按钮的值为"T"，则选中它
              if (element.value === 'T') {
                  element.checked = true;
              }
          }
      }
  } else {
      console.log('表单ID无效或未找到表单元素。');
  }
}

function clickAllToF(formId) {
  // 使用提供的formId获取表单
  var form = document.getElementById(formId);
  if (form) {
      // 遍历表单中的所有元素
      for (var i = 0; i < form.elements.length; i++) {
          var element = form.elements[i];
          // 检查元素是否为单选按钮
          if (element.type === 'radio') {
              // 如果单选按钮的值为"F"，则选中它
              if (element.value === 'F') {
                  element.checked = true;
              }
          }
      }
  } else {
      console.log('表单ID无效或未找到表单元素。');
  }
}

function clickRandomToTOrF(formId) {
  // 使用提供的formId获取表单
  var form = document.getElementById(formId);
  if (form) {
      // 每道题只抽样一次；逐个radio抽样会偏向后面的F，且可能漏答。
      var choices = {};
      for (var i = 0; i < form.elements.length; i++) {
          var element = form.elements[i];
          // 检查元素是否为单选按钮
          if (element.type === 'radio' && /^Q\d+$/.test(element.name)) {
              // 生成一个随机数，随机选择T或F
              if (!Object.prototype.hasOwnProperty.call(choices, element.name))
                  choices[element.name] = Math.random() > 0.5 ? 'T' : 'F';
              var randomValue = choices[element.name];
              // var randomValue = (i % 2 === 0) ? 'T' : 'F';
              element.checked = element.value === randomValue;
          }
      }
  } else {
      console.log('表单ID无效或未找到表单元素。');
  }
}
