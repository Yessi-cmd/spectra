import { useState, useCallback, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Toolbar } from './components/Toolbar';
import { Sidebar } from './components/Sidebar';
import { DetailPanel } from './components/DetailPanel';
import { WelcomeScreen } from './components/WelcomeScreen';
import { ParseResult, MachoInfo, TreeNode, LoadCommandInfo, SegmentInfo, SectionInfo } from './types';
import './index.css';

const DYLIB_CMD_TYPES = new Set(['LoadDylib', 'IdDylib', 'LazyLoadDylib', 'ReexportDylib', 'LoadUpwardDylib']);
const MAX_RECENT = 6;
const SIDEBAR_MIN = 200;
const SIDEBAR_MAX = 600;
// Parse "0x7E000 (516096 bytes)" → 516096, or "0x6699B (420251 bytes)" → 420251
function parseByteCount(s: string): number {
  const m = s.match(/\((\d+) bytes\)/);
  return m ? parseInt(m[1]) : 0;
}

function buildTree(info: MachoInfo, filePath: string): TreeNode[] {
  const tree: TreeNode[] = [];

  tree.push({ id: 'header', label: 'Mach-O Header', type: 'header', data: info.header });

  tree.push({
    id: 'load_commands',
    label: 'Load Commands',
    type: 'load_commands',
    data: info.load_commands,
    children: info.load_commands.map((lc) => {
      let label = lc.cmd_type;
      if (DYLIB_CMD_TYPES.has(lc.cmd_type)) {
        const pathField = lc.details.find(f => f.key === 'Library Path');
        if (pathField?.value) label = pathField.value.split('/').pop() || pathField.value;
      } else if (lc.cmd_type === 'LoadDylinker' || lc.cmd_type === 'IdDylinker') {
        const pathField = lc.details.find(f => f.key === 'Dylinker Path');
        if (pathField?.value) label = pathField.value;
      } else if (lc.cmd_type === 'Rpath') {
        const pathField = lc.details.find(f => f.key === 'Search Path');
        if (pathField?.value) label = `Rpath: ${pathField.value}`;
      }
      return { id: `lc_${lc.index}`, label, type: 'load_command' as const, data: lc };
    }),
  });

  tree.push({
    id: 'segments',
    label: 'Segments',
    type: 'segments',
    data: info.segments,
    children: info.segments.map((seg, i) => ({
      id: `seg_${i}`,
      label: seg.name || '(unnamed)',
      type: 'segment' as const,
      data: seg,
      children: seg.sections.map((sec, j) => ({
        id: `sec_${i}_${j}`,
        label: sec.section_name,
        type: 'section' as const,
        data: sec,
      })),
    })),
  });

  tree.push({ id: 'symbols', label: 'Symbols', type: 'symbols', data: info.symbols });

  if (info.dylibs.length > 0) {
    tree.push({
      id: 'dylibs',
      label: 'Dynamic Libraries',
      type: 'dylibs',
      data: info.dylibs,
      children: info.dylibs.map((lib, i) => ({
        id: `dylib_${i}`,
        label: lib.name.split('/').pop() || lib.name,
        type: 'dylib' as const,
        data: lib,
      })),
    });
  }

  tree.push({ id: 'hex_view', label: 'Hex View', type: 'hex_view', data: { filePath } });

  return tree;
}

function loadRecentFiles(): string[] {
  try { return JSON.parse(localStorage.getItem('spectra-recent') || '[]'); }
  catch { return []; }
}

function saveRecentFiles(files: string[]) {
  localStorage.setItem('spectra-recent', JSON.stringify(files));
}

function App() {
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [selectedArchIndex, setSelectedArchIndex] = useState(0);
  const [treeData, setTreeData] = useState<TreeNode[]>([]);
  const [selectedNode, setSelectedNode] = useState<TreeNode | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hexJumpOffset, setHexJumpOffset] = useState(0);
  const [hexJumpKey, setHexJumpKey] = useState(0);
  const [hexHighlight, setHexHighlight] = useState<{ start: number; length: number } | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [recentFiles, setRecentFiles] = useState<string[]>(loadRecentFiles);
  const [sidebarWidth, setSidebarWidth] = useState(320);

  const isResizing = useRef(false);
  const currentArch = parseResult?.architectures[selectedArchIndex] ?? null;

  // ── File loading ────────────────────────────────────────────────────────────

  const loadFilePath = useCallback(async (path: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await invoke<ParseResult>('parse_file', { path });
      setParseResult(result);
      setSelectedArchIndex(0);
      setTreeData(buildTree(result.architectures[0], result.file_path));
      setSelectedNode(null);
      setHexJumpOffset(0);
      setHexHighlight(null);
      setRecentFiles(prev => {
        const next = [result.file_path, ...prev.filter(p => p !== result.file_path)].slice(0, MAX_RECENT);
        saveRecentFiles(next);
        return next;
      });
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const handleOpenFile = useCallback(async () => {
    try {
      const selected = await open({ multiple: false, filters: [{ name: 'All Files', extensions: ['*'] }] });
      if (selected) await loadFilePath(typeof selected === 'string' ? selected : selected);
    } catch (e) { setError(String(e)); }
  }, [loadFilePath]);

  // ── Drag-drop (real file drop via Tauri) ────────────────────────────────────

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWindow().onDragDropEvent((event) => {
      const type = event.payload.type;
      if (type === 'enter') setIsDraggingOver(true);
      else if (type === 'leave') setIsDraggingOver(false);
      else if (type === 'drop') {
        setIsDraggingOver(false);
        const paths = (event.payload as any).paths as string[] | undefined;
        if (paths && paths.length > 0) loadFilePath(paths[0]);
      }
    }).then(fn => { unlisten = fn; });
    return () => { unlisten?.(); };
  }, [loadFilePath]);

  // ── Window title ─────────────────────────────────────────────────────────────

  useEffect(() => {
    const win = getCurrentWindow();
    if (parseResult) {
      win.setTitle(`Spectra — ${parseResult.file_path.split('/').pop()}`);
    } else {
      win.setTitle('Spectra — Mach-O Visualizer');
    }
  }, [parseResult]);

  // ── Arch switch ──────────────────────────────────────────────────────────────

  const handleArchChange = useCallback((index: number) => {
    if (parseResult) {
      setSelectedArchIndex(index);
      setTreeData(buildTree(parseResult.architectures[index], parseResult.file_path));
      setSelectedNode(null);
      setHexJumpOffset(0);
      setHexHighlight(null);
    }
  }, [parseResult]);

  // ── Node selection ───────────────────────────────────────────────────────────

  const handleNodeSelect = useCallback((node: TreeNode) => {
    setSelectedNode(node);
  }, []);

  // ── Section → Hex View jump ──────────────────────────────────────────────────

  const handleViewInHex = useCallback((offset: number, length = 0) => {
    setHexJumpOffset(offset);
    setHexJumpKey(k => k + 1);   // force HexViewer remount every time
    setHexHighlight(length > 0 ? { start: offset, length } : null);
    setSelectedNode(prev => {
      const hexNode = treeData.find(n => n.id === 'hex_view');
      return hexNode ?? prev;
    });
  }, [treeData]);

  // ── Double-click any tree node → jump to Hex View with highlight ────────────

  const handleNodeDoubleClick = useCallback((node: TreeNode) => {
    let offset: number | null = null;
    let length = 0;
    const arch = currentArch;

    switch (node.type) {
      case 'header': {
        offset = arch?.arch_start ?? 0;
        // Fixed Mach-O header size: 28 bytes (32-bit) or 32 bytes (64-bit)
        length = arch?.header.is_64bit ? 32 : 28;
        break;
      }
      case 'load_commands': {
        const cmds = node.data as LoadCommandInfo[];
        if (cmds.length > 0) {
          offset = cmds[0].file_offset;
          length = cmds.reduce((sum, c) => sum + c.cmd_size, 0);
        }
        break;
      }
      case 'load_command': {
        const lc = node.data as LoadCommandInfo;
        offset = lc.file_offset;
        length = lc.cmd_size;
        break;
      }
      case 'segments': {
        const segs = node.data as SegmentInfo[];
        if (segs.length > 0) {
          offset = parseInt(segs[0].file_offset);
          length = segs.reduce((sum, s) => sum + parseByteCount(s.file_size), 0);
        }
        break;
      }
      case 'segment': {
        const seg = node.data as SegmentInfo;
        offset = parseInt(seg.file_offset);
        length = parseByteCount(seg.file_size);
        break;
      }
      case 'section': {
        const sec = node.data as SectionInfo;
        offset = parseInt(sec.offset);
        length = parseByteCount(sec.size);
        break;
      }
      default:
        break;
    }

    if (offset !== null && !isNaN(offset) && offset >= 0) {
      handleViewInHex(offset, length);
    }
  }, [currentArch, handleViewInHex]);

  // ── Sidebar resize ───────────────────────────────────────────────────────────

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = true;
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      setSidebarWidth(Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, e.clientX)));
    };
    const onUp = () => { isResizing.current = false; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, []);

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="app-container">
      <Toolbar
        parseResult={parseResult}
        currentArch={currentArch}
        selectedArchIndex={selectedArchIndex}
        onArchChange={handleArchChange}
        onOpenFile={handleOpenFile}
        onOpenRecentFile={loadFilePath}
        recentFiles={recentFiles}
        loading={loading}
      />

      {currentArch ? (
        <div className="main-content">
          <Sidebar
            treeData={treeData}
            selectedNode={selectedNode}
            onNodeSelect={handleNodeSelect}
            onNodeDoubleClick={handleNodeDoubleClick}
            width={sidebarWidth}
          />
          <div className="resize-handle" onMouseDown={handleResizeStart} />
          <DetailPanel
            selectedNode={selectedNode}
            machoInfo={currentArch}
            onViewInHex={handleViewInHex}
            hexJumpOffset={hexJumpOffset}
            hexJumpKey={hexJumpKey}
            hexHighlight={hexHighlight}
          />
        </div>
      ) : (
        <WelcomeScreen
          onOpenFile={handleOpenFile}
          onOpenRecentFile={loadFilePath}
          recentFiles={recentFiles}
          error={error}
        />
      )}

      <div className="status-bar">
        <span className="status-bar-item">Spectra v0.1.0</span>
        {currentArch && (
          <>
            <span className="status-bar-item">{currentArch.header.cpu_type}</span>
            <span className="status-bar-item">{currentArch.segments.length} segments</span>
            <span className="status-bar-item">{currentArch.load_commands.length} load commands</span>
            <span className="status-bar-item">{currentArch.symbols.length} symbols</span>
            {parseResult?.is_fat && (
              <span className="status-bar-item">FAT ({parseResult.architectures.length} archs)</span>
            )}
          </>
        )}
      </div>

      {/* Global drag-drop overlay when a file is already open */}
      {isDraggingOver && currentArch && (
        <div className="drag-overlay">
          <div className="drag-overlay-box">
            <div className="drag-overlay-icon">📂</div>
            <div className="drag-overlay-text">Drop to open file</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
