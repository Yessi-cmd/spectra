import { useState, useCallback } from 'react';
import { TreeNode, MachoInfo, MachoHeader, LoadCommandInfo, SegmentInfo, SectionInfo, SymbolInfo, DylibInfo, DetailField } from '../types';
import { HexViewer } from './HexViewer';

interface DetailPanelProps {
    selectedNode: TreeNode | null;
    machoInfo: MachoInfo;
    onViewInHex?: (offset: number, length?: number) => void;
    hexJumpOffset?: number;
    hexJumpKey?: number;
    hexHighlight?: { start: number; length: number } | null;
}

// ── Copy helpers ────────────────────────────────────────────────────────────

function CopyButton({ value }: { value: string }) {
    const [copied, setCopied] = useState(false);
    const handleCopy = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        });
    }, [value]);
    return (
        <button className={`copy-btn ${copied ? 'copied' : ''}`} onClick={handleCopy} title="Copy">
            {copied ? '✓' : '⎘'}
        </button>
    );
}

function CopyableCell({ value, className }: { value: string; className: string }) {
    return (
        <td className="kv-value-cell">
            <span className={className}>{value}</span>
            <CopyButton value={value} />
        </td>
    );
}

function FieldValue({ field }: { field: DetailField }) {
    let className = 'kv-value';
    if (field.value_type === 'hex') className += ' hex';
    else if (field.value_type === 'number') className += ' number';
    else if (field.value_type === 'path') className += ' path';
    return (
        <td className="kv-value-cell">
            <span className={className}>{field.value}</span>
            <CopyButton value={field.value} />
        </td>
    );
}

// ── Header ──────────────────────────────────────────────────────────────────

function HeaderDetail({ header }: { header: MachoHeader }) {
    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">📋 Mach-O Header</div>
                <div className="detail-panel-subtitle">File identification and metadata</div>
            </div>
            <div className="detail-panel-content">
                <table className="kv-table">
                    <tbody>
                        <tr><td className="kv-key">Magic</td><CopyableCell value={`${header.magic} (${header.magic_hex})`} className="kv-value hex" /></tr>
                        <tr><td className="kv-key">CPU Type</td><CopyableCell value={header.cpu_type} className="kv-value type" /></tr>
                        <tr><td className="kv-key">CPU Subtype</td><CopyableCell value={String(header.cpu_subtype)} className="kv-value number" /></tr>
                        <tr><td className="kv-key">File Type</td><CopyableCell value={header.file_type} className="kv-value type" /></tr>
                        <tr><td className="kv-key">Architecture</td><CopyableCell value={header.is_64bit ? '64-bit' : '32-bit'} className="kv-value" /></tr>
                        <tr><td className="kv-key">Number of Commands</td><CopyableCell value={String(header.n_cmds)} className="kv-value number" /></tr>
                        <tr><td className="kv-key">Size of Commands</td><CopyableCell value={`${header.size_of_cmds} bytes`} className="kv-value number" /></tr>
                        <tr>
                            <td className="kv-key">Flags</td>
                            <td className="kv-value-cell">
                                <span className="kv-value">
                                    {header.flags.map((f, i) => <span key={i} className="detail-tag detail-tag-flag">{f}</span>)}
                                </span>
                                <CopyButton value={header.flags.join(', ')} />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Load Commands overview ───────────────────────────────────────────────────

function LoadCommandsDetail({ commands }: { commands: LoadCommandInfo[] }) {
    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">📦 Load Commands</div>
                <div className="detail-panel-subtitle">{commands.length} commands</div>
            </div>
            <div className="detail-panel-content">
                <table className="lc-table">
                    <thead><tr><th>#</th><th>Type</th><th>Size</th><th>Summary</th></tr></thead>
                    <tbody>
                        {commands.map(cmd => (
                            <tr key={cmd.index}>
                                <td className="lc-index">{cmd.index}</td>
                                <td className="lc-type">{cmd.cmd_type}</td>
                                <td className="kv-value number">{cmd.cmd_size}</td>
                                <td className="lc-details">{cmd.details[0]?.value ?? ''}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Single Load Command ──────────────────────────────────────────────────────

function LoadCommandDetail({ cmd }: { cmd: LoadCommandInfo }) {
    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">⚙️ {cmd.cmd_type}</div>
                <div className="detail-panel-subtitle">Load Command #{cmd.index}</div>
            </div>
            <div className="detail-panel-content">
                <table className="kv-table">
                    <tbody>
                        <tr><td className="kv-key">Index</td><CopyableCell value={String(cmd.index)} className="kv-value number" /></tr>
                        <tr><td className="kv-key">Command Type</td><CopyableCell value={cmd.cmd_type} className="kv-value type" /></tr>
                        <tr><td className="kv-key">Command ID</td><CopyableCell value={`0x${cmd.cmd_id.toString(16).toUpperCase()}`} className="kv-value hex" /></tr>
                        <tr><td className="kv-key">Command Size</td><CopyableCell value={`${cmd.cmd_size} bytes`} className="kv-value number" /></tr>
                        {cmd.details.map((field, i) => (
                            <tr key={i}><td className="kv-key">{field.key}</td><FieldValue field={field} /></tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Segment ──────────────────────────────────────────────────────────────────

function SegmentDetail({ segment }: { segment: SegmentInfo }) {
    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">📐 {segment.name || '(unnamed)'}</div>
                <div className="detail-panel-subtitle">Segment — {segment.n_sections} sections</div>
            </div>
            <div className="detail-panel-content">
                <table className="kv-table">
                    <tbody>
                        <tr><td className="kv-key">Segment Name</td><CopyableCell value={segment.name} className="kv-value type" /></tr>
                        <tr><td className="kv-key">VM Address</td><CopyableCell value={segment.vm_addr} className="kv-value hex" /></tr>
                        <tr><td className="kv-key">VM Size</td><CopyableCell value={segment.vm_size} className="kv-value number" /></tr>
                        <tr><td className="kv-key">File Offset</td><CopyableCell value={segment.file_offset} className="kv-value hex" /></tr>
                        <tr><td className="kv-key">File Size</td><CopyableCell value={segment.file_size} className="kv-value number" /></tr>
                        <tr><td className="kv-key">Max Protection</td><CopyableCell value={segment.max_prot} className="kv-value hex" /></tr>
                        <tr><td className="kv-key">Init Protection</td><CopyableCell value={segment.init_prot} className="kv-value hex" /></tr>
                    </tbody>
                </table>
                {segment.sections.length > 0 && (
                    <>
                        <h3 style={{ margin: '24px 0 12px', fontSize: 13, color: 'var(--text-secondary)' }}>
                            Sections ({segment.sections.length})
                        </h3>
                        <table className="lc-table">
                            <thead><tr><th>Name</th><th>Address</th><th>Size</th><th>Offset</th></tr></thead>
                            <tbody>
                                {segment.sections.map((sec, i) => (
                                    <tr key={i}>
                                        <td className="lc-type">{sec.section_name}</td>
                                        <td className="kv-value hex">{sec.addr}</td>
                                        <td className="kv-value number">{sec.size}</td>
                                        <td className="kv-value hex">{sec.offset}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </>
                )}
            </div>
        </div>
    );
}

// ── Section ──────────────────────────────────────────────────────────────────

function SectionDetail({ section, onViewInHex }: { section: SectionInfo; onViewInHex?: (offset: number, length?: number) => void }) {
    const rawOffset = parseInt(section.offset);  // JS parseInt handles "0x..." automatically
    const rawSize = (() => { const m = section.size.match(/\((\d+) bytes\)/); return m ? parseInt(m[1]) : 0; })();

    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">📄 {section.section_name}</div>
                <div className="detail-panel-subtitle">
                    Section in {section.segment_name}
                    {onViewInHex && !isNaN(rawOffset) && rawOffset > 0 && (
                        <button
                            className="toolbar-btn section-hex-btn"
                            onClick={() => onViewInHex(rawOffset, rawSize)}
                            title="Open this section in Hex View"
                        >
                            🔢 View in Hex
                        </button>
                    )}
                </div>
            </div>
            <div className="detail-panel-content">
                <table className="kv-table">
                    <tbody>
                        <tr><td className="kv-key">Section Name</td><CopyableCell value={section.section_name} className="kv-value type" /></tr>
                        <tr><td className="kv-key">Segment Name</td><CopyableCell value={section.segment_name} className="kv-value type" /></tr>
                        <tr><td className="kv-key">Address</td><CopyableCell value={section.addr} className="kv-value hex" /></tr>
                        <tr><td className="kv-key">Size</td><CopyableCell value={section.size} className="kv-value number" /></tr>
                        <tr><td className="kv-key">File Offset</td><CopyableCell value={section.offset} className="kv-value hex" /></tr>
                        <tr><td className="kv-key">Alignment</td><CopyableCell value={`${section.align} bytes`} className="kv-value number" /></tr>
                        <tr><td className="kv-key">Type</td><CopyableCell value={section.section_type} className="kv-value type" /></tr>
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Symbols ──────────────────────────────────────────────────────────────────

function SymbolsDetail({ symbols }: { symbols: SymbolInfo[] }) {
    const [query, setQuery] = useState('');

    const filtered = query.trim()
        ? symbols.filter(s => s.name.toLowerCase().includes(query.toLowerCase()))
        : symbols;

    const displayed = filtered.slice(0, 500);

    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">🔤 Symbol Table</div>
                <div className="detail-panel-subtitle">
                    {query
                        ? `${filtered.length} match${filtered.length !== 1 ? 'es' : ''} (of ${symbols.length})`
                        : `${symbols.length} symbols${symbols.length >= 5000 ? ' (capped at 5000)' : ''}`}
                </div>
            </div>
            <div className="symbol-search-bar">
                <input
                    className="symbol-search-input"
                    type="text"
                    placeholder="Filter symbols…"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    spellCheck={false}
                />
                {query && (
                    <button className="copy-btn" onClick={() => setQuery('')} title="Clear">✕</button>
                )}
            </div>
            <div className="detail-panel-content">
                <table className="lc-table">
                    <thead>
                        <tr><th>Name</th><th>Value</th><th>Type</th><th>Section</th></tr>
                    </thead>
                    <tbody>
                        {displayed.map((sym, i) => (
                            <tr key={i}>
                                <td className="sym-name">{sym.name}</td>
                                <td className="kv-value hex">{sym.n_value}</td>
                                <td className="kv-value type">{sym.symbol_type}</td>
                                <td className="kv-value number">{sym.n_sect || '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {filtered.length > 500 && (
                    <div style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 12 }}>
                        Showing 500 of {filtered.length} matches
                    </div>
                )}
                {filtered.length === 0 && (
                    <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 12 }}>
                        No symbols match "{query}"
                    </div>
                )}
            </div>
        </div>
    );
}

// ── Dynamic Libraries ────────────────────────────────────────────────────────

function DylibsDetail({ dylibs }: { dylibs: DylibInfo[] }) {
    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">🔗 Dynamic Libraries</div>
                <div className="detail-panel-subtitle">{dylibs.length} dependencies</div>
            </div>
            <div className="detail-panel-content">
                <table className="lc-table">
                    <thead><tr><th>#</th><th>Library Path</th><th>Current Version</th><th>Compat Version</th></tr></thead>
                    <tbody>
                        {dylibs.map((lib, i) => (
                            <tr key={i}>
                                <td className="lc-index">{i}</td>
                                <td className="lc-type">{lib.name}</td>
                                <td className="kv-value number">{lib.current_version || '—'}</td>
                                <td className="kv-value number">{lib.compatibility_version || '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function DylibDetail({ dylib }: { dylib: DylibInfo }) {
    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">📚 {dylib.name.split('/').pop()}</div>
                <div className="detail-panel-subtitle">Dynamic Library Dependency</div>
            </div>
            <div className="detail-panel-content">
                <table className="kv-table">
                    <tbody>
                        <tr><td className="kv-key">Full Path</td><CopyableCell value={dylib.name} className="kv-value path" /></tr>
                        {dylib.current_version && (
                            <tr><td className="kv-key">Current Version</td><CopyableCell value={dylib.current_version} className="kv-value number" /></tr>
                        )}
                        {dylib.compatibility_version && (
                            <tr><td className="kv-key">Compatibility Version</td><CopyableCell value={dylib.compatibility_version} className="kv-value number" /></tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Segments overview ────────────────────────────────────────────────────────

function SegmentsOverview({ segments }: { segments: SegmentInfo[] }) {
    return (
        <div className="fade-in">
            <div className="detail-panel-header">
                <div className="detail-panel-title">🧩 Segments Overview</div>
                <div className="detail-panel-subtitle">
                    {segments.length} segments, {segments.reduce((a, s) => a + s.n_sections, 0)} sections total
                </div>
            </div>
            <div className="detail-panel-content">
                <table className="lc-table">
                    <thead><tr><th>Name</th><th>VM Address</th><th>VM Size</th><th>Sections</th></tr></thead>
                    <tbody>
                        {segments.map((seg, i) => (
                            <tr key={i}>
                                <td className="lc-type">{seg.name || '(unnamed)'}</td>
                                <td className="kv-value hex">{seg.vm_addr}</td>
                                <td className="kv-value number">{seg.vm_size}</td>
                                <td className="kv-value number">{seg.n_sections}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Main export ──────────────────────────────────────────────────────────────

export function DetailPanel({ selectedNode, machoInfo, onViewInHex, hexJumpOffset = 0, hexJumpKey = 0, hexHighlight }: DetailPanelProps) {
    if (!selectedNode) {
        return <div className="detail-panel"><HeaderDetail header={machoInfo.header} /></div>;
    }

    let content: React.ReactNode;

    switch (selectedNode.type) {
        case 'header':
            content = <HeaderDetail header={selectedNode.data as MachoHeader} />;
            break;
        case 'load_commands':
            content = <LoadCommandsDetail commands={selectedNode.data as LoadCommandInfo[]} />;
            break;
        case 'load_command':
            content = <LoadCommandDetail cmd={selectedNode.data as LoadCommandInfo} />;
            break;
        case 'segments':
            content = <SegmentsOverview segments={selectedNode.data as SegmentInfo[]} />;
            break;
        case 'segment':
            content = <SegmentDetail segment={selectedNode.data as SegmentInfo} />;
            break;
        case 'section':
            content = <SectionDetail section={selectedNode.data as SectionInfo} onViewInHex={onViewInHex} />;
            break;
        case 'symbols':
            content = <SymbolsDetail symbols={selectedNode.data as SymbolInfo[]} />;
            break;
        case 'dylibs':
            content = <DylibsDetail dylibs={selectedNode.data as DylibInfo[]} />;
            break;
        case 'dylib':
            content = <DylibDetail dylib={selectedNode.data as DylibInfo} />;
            break;
        case 'hex_view':
            content = (
                <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
                    <div className="detail-panel-header">
                        <div className="detail-panel-title">🔢 Hex View</div>
                        <div className="detail-panel-subtitle">
                            Raw binary data
                            {hexHighlight && (
                                <span className="hex-highlight-badge">
                                    highlight: 0x{hexHighlight.start.toString(16).toUpperCase()} — 0x{(hexHighlight.start + hexHighlight.length - 1).toString(16).toUpperCase()} ({hexHighlight.length} bytes)
                                </span>
                            )}
                        </div>
                    </div>
                    <HexViewer
                        key={hexJumpKey}
                        filePath={selectedNode.data.filePath}
                        initialOffset={hexJumpOffset}
                        highlightStart={hexHighlight?.start}
                        highlightLength={hexHighlight?.length}
                    />
                </div>
            );
            break;
        default:
            content = <div className="detail-panel-header"><div className="detail-panel-title">Select an item</div></div>;
    }

    return <div className="detail-panel">{content}</div>;
}
