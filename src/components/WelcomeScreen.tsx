import { useState, useCallback, DragEvent } from 'react';

interface WelcomeScreenProps {
    onOpenFile: () => void;
    onOpenRecentFile: (path: string) => void;
    recentFiles: string[];
    error: string | null;
}

export function WelcomeScreen({ onOpenFile, onOpenRecentFile, recentFiles, error }: WelcomeScreenProps) {
    const [dragging, setDragging] = useState(false);

    const handleDragOver = useCallback((e: DragEvent) => { e.preventDefault(); setDragging(true); }, []);
    const handleDragLeave = useCallback(() => setDragging(false), []);
    const handleDrop = useCallback((e: DragEvent) => {
        e.preventDefault();
        setDragging(false);
        // Tauri's native drop event handles actual file paths; this is a fallback.
        onOpenFile();
    }, [onOpenFile]);

    return (
        <div className="welcome-screen">
            <div className="welcome-icon">🔬</div>
            <div className="welcome-title">Spectra</div>
            <div className="welcome-subtitle">
                Mach-O File Visualizer & Analyzer<br />
                Open a Mach-O file to explore its structure
            </div>

            <div
                className={`welcome-drop-zone ${dragging ? 'dragging' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={onOpenFile}
            >
                <div className="welcome-drop-text">Drop a Mach-O file here, or click to browse</div>
                <div className="welcome-drop-hint">Supports executables, dynamic libraries, object files, and more</div>
            </div>

            <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 8 }}>
                <span style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>or</span>
                <button className="welcome-btn" onClick={onOpenFile}>📂 Open File</button>
            </div>

            {/* Recent files */}
            {recentFiles.length > 0 && (
                <div className="recent-files">
                    <div className="recent-files-title">Recent Files</div>
                    <div className="recent-files-list">
                        {recentFiles.map((path, i) => {
                            const name = path.split('/').pop() || path;
                            const dir = path.split('/').slice(0, -1).join('/');
                            return (
                                <button
                                    key={i}
                                    className="recent-file-item"
                                    onClick={() => onOpenRecentFile(path)}
                                    title={path}
                                >
                                    <span className="recent-file-icon">📄</span>
                                    <span className="recent-file-info">
                                        <span className="recent-file-name">{name}</span>
                                        <span className="recent-file-dir">{dir}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {error && (
                <div style={{
                    marginTop: 16, padding: '12px 20px', borderRadius: 8,
                    background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)',
                    color: 'var(--accent-red)', fontSize: 12, maxWidth: 400, textAlign: 'center',
                }}>
                    {error}
                </div>
            )}

            <div style={{ position: 'absolute', bottom: 24, fontSize: 11, color: 'var(--text-muted)' }}>
                Spectra v0.1.0 — Built with Tauri + React + Rust
            </div>
        </div>
    );
}
