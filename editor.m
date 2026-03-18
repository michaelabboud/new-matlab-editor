function editor()
% EDITOR  Launch the modern MATLAB Editor
%   editor() opens the hybrid MATLAB/VS Code editor in a uifigure window.

  htmlFile = fullfile(fileparts(mfilename('fullpath')), 'html', 'index.html');

  % Create figure
  fig = uifigure( ...
    'Name',     'MATLAB Editor', ...
    'Position', [100 100 1200 750], ...
    'Color',    [0.118 0.118 0.118] ...   % dark (#1E1E1E)
  );

  % Grid layout fills the figure automatically — no Position updates needed
  % (updating uihtml Position triggers an HTML reload, resetting editor state)
  gl = uigridlayout(fig, [1 1]);
  gl.Padding = [0 0 0 0];

  % Full-window HTML component inside grid (auto-resizes with figure)
  h = uihtml(gl, 'HTMLSource', htmlFile);

  % ── JS → MATLAB event handlers ────────────────────────────────────────
  h.HTMLEventReceivedFcn = @(~, evt) handleEvent(h, evt);
end

% ── Event dispatcher ──────────────────────────────────────────────────────
function handleEvent(h, evt)
  switch evt.HTMLEventName
    case 'openFile',  openFile(h)
    case 'saveFile',  saveFile(h, evt.HTMLEventData)
    case 'newFile',   % nothing needed on MATLAB side for now
    case 'runCode',   runCode(h, evt.HTMLEventData)
  end
end

% ── Open file ─────────────────────────────────────────────────────────────
function openFile(h)
  [fname, fpath] = uigetfile({'*.m','MATLAB Files (*.m)'}, 'Open File');
  if isequal(fname, 0), return; end
  fullPath = fullfile(fpath, fname);
  content  = fileread(fullPath);
  sendEventToHTMLSource(h, 'loadFile', struct('path', fullPath, 'content', content));
end

% ── Save file ─────────────────────────────────────────────────────────────
function saveFile(h, data)
  if isfield(data, 'path') && ~isempty(data.path)
    fid = fopen(data.path, 'w');
    fwrite(fid, data.content, 'char');
    fclose(fid);
  else
    % No existing path — prompt for location
    [fname, fpath] = uiputfile({'*.m','MATLAB Files (*.m)'}, 'Save File', 'Untitled.m');
    if isequal(fname, 0), return; end
    fullPath = fullfile(fpath, fname);
    fid = fopen(fullPath, 'w');
    fwrite(fid, data.content, 'char');
    fclose(fid);
    % Tell JS the new path
    sendEventToHTMLSource(h, 'loadFile', struct('path', fullPath, 'content', data.content));
  end
end

% ── Run code ──────────────────────────────────────────────────────────────
function runCode(h, data) %#ok<INUSL>
  if isfield(data, 'path') && ~isempty(data.path)
    % Run saved file by path (preserves workspace correctly)
    [~, name] = fileparts(data.path);
    evalin('base', name);
  else
    % Run unsaved code via temp file
    tmp = [tempname '.m'];
    fid = fopen(tmp, 'w');
    fwrite(fid, data.code, 'char');
    fclose(fid);
    evalin('base', ['run(''' tmp ''')']);
  end
end
