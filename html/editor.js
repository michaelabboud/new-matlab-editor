// ── Monaco loader ──────────────────────────────────────────────────────────
require.config({
  paths: { vs: 'node_modules/monaco-editor/min/vs' }
});

require(['vs/editor/editor.main'], function () {

  // ── MATLAB language definition ─────────────────────────────────────────
  monaco.languages.register({ id: 'matlab' });

  monaco.languages.setMonarchTokensProvider('matlab', {
    keywords: [
      'break','case','catch','classdef','continue','else','elseif','end',
      'for','function','global','if','otherwise','parfor','persistent',
      'return','spmd','switch','try','while','true','false'
    ],
    builtins: [
      'disp','fprintf','sprintf','size','length','numel','zeros','ones',
      'eye','rand','randn','linspace','plot','figure','hold','grid',
      'xlabel','ylabel','title','legend','sum','max','min','mean','std',
      'abs','sqrt','sin','cos','tan','exp','log','mod','rem','floor',
      'ceil','round','sort','unique','find','any','all','isempty','isequal',
      'cellfun','arrayfun','struct','cell','num2str','str2num','str2double'
    ],
    tokenizer: {
      root: [
        // Line comments
        [/%.*$/, 'comment'],
        // Strings (single-quoted)
        [/'([^'\\]|\\.)*'/, 'string'],
        // Double-quoted strings
        [/"([^"\\]|\\.)*"/, 'string'],
        // Numbers
        [/\b\d+\.?\d*([eE][+-]?\d+)?[ij]?\b/, 'number'],
        // Keywords
        [/\b(break|case|catch|classdef|continue|else|elseif|end|for|function|global|if|otherwise|parfor|persistent|return|spmd|switch|try|while|true|false)\b/, 'keyword'],
        // Builtins
        [/\b(disp|fprintf|sprintf|size|length|numel|zeros|ones|eye|rand|randn|linspace|plot|figure|hold|grid|xlabel|ylabel|title|legend|sum|max|min|mean|std|abs|sqrt|sin|cos|tan|exp|log|mod|rem|floor|ceil|round|sort|unique|find|any|all|isempty|isequal|cellfun|arrayfun|struct|cell|num2str|str2num|str2double)\b/, 'predefined'],
        // Operators
        [/[+\-*\/\\^@&|~<>=!]+/, 'operator'],
        // Identifiers
        [/[a-zA-Z_]\w*/, 'identifier'],
      ]
    }
  });

  // ── Theme (MATLAB dark) ────────────────────────────────────────────────
  monaco.editor.defineTheme('matlab-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment',    foreground: '6A9955', fontStyle: 'italic' },
      { token: 'string',     foreground: 'CE9178' },
      { token: 'keyword',    foreground: '569CD6', fontStyle: 'bold'   },
      { token: 'number',     foreground: 'B5CEA8' },
      { token: 'predefined', foreground: 'DCDCAA' },
      { token: 'operator',   foreground: 'D4D4D4' },
      { token: 'identifier', foreground: 'D4D4D4' },
    ],
    colors: {
      'editor.background':               '#1E1E1E',
      'editor.foreground':               '#D4D4D4',
      'editorLineNumber.foreground':     '#858585',
      'editorCursor.foreground':         '#AEAFAD',
      'editor.lineHighlightBackground':  '#2A2A2A',
      'editorIndentGuide.background1':   '#404040',
      'editor.selectionBackground':      '#264F78',
    }
  });

  // ── Create editor ──────────────────────────────────────────────────────
  const editor = monaco.editor.create(
    document.getElementById('editor-container'), {
      language:        'matlab',
      theme:           'matlab-dark',
      value:           '% New script\n\n',
      fontSize:        14,
      fontFamily:      '"Consolas", "Courier New", monospace',
      lineNumbers:     'on',
      minimap:         { enabled: false },
      scrollBeyondLastLine: false,
      automaticLayout: false,
      tabSize:         4,
      insertSpaces:    true,
      wordWrap:        'off',
      renderWhitespace:'selection',
      smoothScrolling: true,
    }
  );

  // Resize handling: window event as fast path + polling fallback
  // (MATLAB's uihtml webview may not fire window.resize reliably)
  window.addEventListener('resize', () => editor.layout());
  let _lastW = 0, _lastH = 0;
  setInterval(() => {
    const el = document.getElementById('editor-container');
    const w = el.clientWidth, h = el.clientHeight;
    if (w !== _lastW || h !== _lastH) {
      _lastW = w; _lastH = h;
      editor.layout();
    }
  }, 100);

  // ── Status bar: cursor position ────────────────────────────────────────
  const posEl = document.getElementById('status-position');
  editor.onDidChangeCursorPosition(e => {
    posEl.textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`;
  });

  // ── State ──────────────────────────────────────────────────────────────
  let currentFilePath = null;

  function setFileLabel(path) {
    currentFilePath = path;
    const name = path ? path.split(/[\\/]/).pop() : 'Untitled.m';
    document.getElementById('file-label').textContent = name;
  }

  // ── MATLAB ↔ JS event bridge ──────────────────────────────────────────
  // setup() is called automatically by MATLAB's uihtml with the component ref
  let _htmlComp = null;

  function setup(matlabWindow) {
    _htmlComp = matlabWindow;  // store so sendToMatlab can use it

    matlabWindow.on('loadFile', function (data) {
      editor.setValue(data.content);
      setFileLabel(data.path);
    });

    matlabWindow.on('setTheme', function (data) {
      monaco.editor.setTheme(data.theme === 'dark' ? 'matlab-dark' : 'vs');
    });
  }

  function sendToMatlab(event, data) {
    if (_htmlComp) {
      _htmlComp.trigger(event, data);
    }
  }

  // Toolbar buttons
  document.getElementById('btn-new').onclick = () => {
    editor.setValue('% New script\n\n');
    setFileLabel(null);
    sendToMatlab('newFile', {});
  };

  document.getElementById('btn-open').onclick = () => {
    sendToMatlab('openFile', {});
  };

  document.getElementById('btn-save').onclick = () => {
    sendToMatlab('saveFile', {
      content: editor.getValue(),
      path:    currentFilePath
    });
  };

  document.getElementById('btn-run').onclick = runScript;

  document.getElementById('btn-run-section').onclick = () => {
    const model    = editor.getModel();
    const pos      = editor.getPosition();
    const allLines = model.getLinesContent();
    // Find section boundaries (%% markers)
    let start = 0, end = allLines.length;
    for (let i = pos.lineNumber - 2; i >= 0; i--) {
      if (allLines[i].startsWith('%%')) { start = i + 1; break; }
    }
    for (let i = pos.lineNumber; i < allLines.length; i++) {
      if (allLines[i].startsWith('%%')) { end = i; break; }
    }
    const sectionCode = allLines.slice(start, end).join('\n');
    sendToMatlab('runCode', { code: sectionCode, path: currentFilePath });
  };

  document.getElementById('btn-comment').onclick = () => {
    const sel   = editor.getSelection();
    const model = editor.getModel();
    const edits = [];
    for (let ln = sel.startLineNumber; ln <= sel.endLineNumber; ln++) {
      edits.push({ range: new monaco.Range(ln, 1, ln, 1), text: '% ' });
    }
    editor.executeEdits('comment', edits);
  };

  document.getElementById('btn-uncomment').onclick = () => {
    const sel   = editor.getSelection();
    const model = editor.getModel();
    const edits = [];
    for (let ln = sel.startLineNumber; ln <= sel.endLineNumber; ln++) {
      const line = model.getLineContent(ln);
      const m    = line.match(/^(%\s?)/);
      if (m) {
        edits.push({
          range: new monaco.Range(ln, 1, ln, m[1].length + 1),
          text:  ''
        });
      }
    }
    editor.executeEdits('uncomment', edits);
  };

  document.getElementById('btn-indent').onclick = () => {
    editor.trigger('keyboard', 'editor.action.indentLines', null);
  };

  document.getElementById('btn-unindent').onclick = () => {
    editor.trigger('keyboard', 'editor.action.outdentLines', null);
  };

  // ── Keyboard shortcuts ────────────────────────────────────────────────
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
    sendToMatlab('saveFile', { content: editor.getValue(), path: currentFilePath });
  });

  editor.addCommand(monaco.KeyCode.F5, runScript);

  function runScript() {
    sendToMatlab('runCode', { code: editor.getValue(), path: currentFilePath });
  }

  // ── Expose setup for MATLAB uihtml ─────────────────────────────────────
  window.setup = setup;
  window.matlabEditor = { editor, setFileLabel };
});
