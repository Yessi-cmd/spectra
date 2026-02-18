import { useState, useRef, useEffect } from 'react';
import { ParseResult, MachoInfo } from '../types';

interface ToolbarProps {
    parseResult: ParseResult | null;
    currentArch: MachoInfo | null;
    selectedArchIndex: number;
    onArchChange: (index: number) => void;
    onOpenFile: () => void;
    onOpenRecentFile: (path: string) => void;
    recentFiles: string[];
    loading: boolean;
}

function formatFileSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export function Toolbar({ parseResult, currentArch, selectedArchIndex, onArchChange, onOpenFile, onOpenRecentFile, recentFiles, loading }: ToolbarProps) {
    const [recentOpen, setRecentOpen] = useState(false);
    const recentRef = useRef<HTMLDivElement>(null);

    // Close dropdown when clicking outside
    useEffect(() => {
        if (!recentOpen) return;
        const handler = (e: MouseEvent) => {
            if (recentRef.current && !recentRef.current.contains(e.target as Node)) {
                setRecentOpen(false);
            }
        };
        window.addEventListener('mousedown', handler);
        return () => window.removeEventListener('mousedown', handler);
    }, [recentOpen]);

    return (
        <div className="toolbar">
            <div className="toolbar-logo">
                <div className="toolbar-logo-icon">S</div>
                <span className="toolbar-logo-text">Spectra</span>
            </div>

            <div className="toolbar-divider" />

            <button
                className="toolbar-btn toolbar-btn-primary"
                onClick={onOpenFile}
                disabled={loading}
            >
                {loading ? (
                    <><div className="loading-spinner" />Parsing...</>
                ) : (
                    <>📂 Open File</>
                )}
            </button>

            {/* Recent files dropdown */}
            {recentFiles.length > 0 && (
                <div className="recent-dropdown-wrap" ref={recentRef}>
                    <button
                        className={`toolbar-btn ${recentOpen ? 'active' : ''}`}
                        onClick={() => setRecentOpen(v => !v)}
                        title="Recent files"
                    >
                        ⏱ Recent ▾
                    </button>
                    {recentOpen && (
                        <div className="recent-dropdown">
                            {recentFiles.map((path, i) => (
                                <button
                                    key={i}
                                    className="recent-dropdown-item"
                                    onClick={() => { onOpenRecentFile(path); setRecentOpen(false); }}
                                    title={path}
                                >
                                    <span className="recent-dropdown-name">
                                        {path.split('/').pop()}
                                    </span>
                                    <span className="recent-dropdown-dir">
                                        {path.split('/').slice(0, -1).join('/')}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {parseResult && currentArch && (
                <>
                    <div className="toolbar-divider" />

                    {parseResult.is_fat && parseResult.architectures.length > 1 && (
                        <div className="arch-selector">
                            {parseResult.architectures.map((arch, i) => (
                                <button
                                    key={i}
                                    className={`arch-btn ${i === selectedArchIndex ? 'active' : ''}`}
                                    onClick={() => onArchChange(i)}
                                >
                                    {arch.header.cpu_type}
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="toolbar-file-info">
                        <span className="toolbar-file-name">
                            {parseResult.file_path.split('/').pop()}
                        </span>
                        <span className="toolbar-file-size">
                            {formatFileSize(parseResult.file_size)}
                        </span>
                        <span className="toolbar-badge toolbar-badge-arch">
                            {currentArch.header.cpu_type}
                        </span>
                        <span className="toolbar-badge toolbar-badge-type">
                            {currentArch.header.is_64bit ? '64-bit' : '32-bit'}
                        </span>
                        {parseResult.is_fat && (
                            <span className="toolbar-badge toolbar-badge-fat">
                                FAT × {parseResult.architectures.length}
                            </span>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}
